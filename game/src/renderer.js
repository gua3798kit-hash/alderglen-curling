// Award-grade Top-Down Curling Renderer for Alderglen Pavilion v2:
// - Full-width monumental sheet inside LAYOUT.SHEET_PANEL (1260x546) with 4 bespoke alpine venue themes
//   (Alderglen Glasshouse, Tarnmere Boathouse, Kestrel Ridge Lodge, Cairnstone Grand Hall)
// - Dynamic dual-camera (Full Sheet <-> 1.64x House Close-Up) with smooth lerping, snapCamera support,
//   and interactive Full-Sheet Corner Minimap inside LAYOUT.MINIMAP_RECT
// - Expressive top-down illustrated curlers with knit beanies, team parkas, sliding boots & carbon brooms
// - Organic crystalline swept melt ribbons, persistent Glaze Lanes, and sunlit thaw sunBands
// - Unmistakable zero-overlap on-ice decision storytelling: Top-Left Tactical Banner, Bottom-Left Live
//   Sweep Outcome Card, 3-way Aim Curves, Live No-Sweep vs Sweep-Now Divergence & Zero-Overlap Brass Calipers

import { SHEET, LAYOUT, TEAMS, PALETTE, ICE_CONDITIONS } from './config.js';
import { getRinkById } from './rinks.js';
import { isInFreeGuardZone, evaluateHouse } from './rules.js';

const HOUSE_ZOOM_FACTOR = 1.64;
const HOUSE_FOCUS_X = 13.75;
const HOUSE_FOCUS_Y = 0.0;

export class RinkRenderer {
  constructor(canvas, textures) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.textures = textures;
    this.icePattern = textures.icePebble ? this.ctx.createPattern(textures.icePebble, 'repeat') : null;
    this.timberPattern = textures.timberDeck ? this.ctx.createPattern(textures.timberDeck, 'repeat') : null;
    this.darkTimberPattern = textures.darkTimberDeck
      ? this.ctx.createPattern(textures.darkTimberDeck, 'repeat')
      : this.timberPattern;

    // Base full-sheet transform & corner minimap transform
    this.fullView = this.buildFullSheetTransform();
    this.mainView = this.fullView; // backward-compatible alias
    this.minimapView = this.buildMinimapTransform();

    // Dynamic camera state (0 = Full Sheet, 1 = 1.64x House Close-Up)
    this.camT = 0;
    this._cameraInitialized = false;
    this._pendingDt = 0;
    this.activeView = this.computeInterpolatedView(0);

    // Transient visual juice: frost spray, granite impact shock-rings
    this.particles = [];
    this.shockRings = [];
  }

  buildFullSheetTransform() {
    const p = LAYOUT.SHEET_PANEL;
    const padX = 20;
    const padY = 68;
    const availW = p.w - padX * 2;
    const availH = p.h - padY * 2;
    const worldW = SHEET.X_MAX - SHEET.X_MIN;
    const worldH = SHEET.HALF_WIDTH * 2;
    const scale = Math.min(availW / worldW, availH / worldH);

    const sheetPxW = worldW * scale;
    const sheetPxH = worldH * scale;
    const centerX = (SHEET.X_MIN + SHEET.X_MAX) * 0.5;
    const originX = p.x + p.w * 0.5 - centerX * scale;
    const originY = p.y + p.h * 0.5;
    const iceLeft = originX + SHEET.X_MIN * scale;
    const iceTop = originY - SHEET.HALF_WIDTH * scale;

    return {
      panel: p,
      scale,
      zoom: 1.0,
      centerX,
      centerY: 0,
      originX,
      originY,
      iceLeft,
      iceTop,
      iceRight: iceLeft + sheetPxW,
      iceBottom: iceTop + sheetPxH,
      iceW: sheetPxW,
      iceH: sheetPxH,
    };
  }

  buildMinimapTransform() {
    const rect = LAYOUT.MINIMAP_RECT ?? { x: 26, y: 98, w: 288, h: 98 };
    const headerH = 16;
    const padX = 8;
    const padY = 5;
    const boxX = rect.x + padX;
    const boxY = rect.y + headerH + padY;
    const boxW = rect.w - padX * 2;
    const boxH = rect.h - headerH - padY * 2;

    const worldW = SHEET.X_MAX - SHEET.X_MIN;
    const worldH = SHEET.HALF_WIDTH * 2;
    const scale = Math.min(boxW / worldW, boxH / worldH);
    const sheetPxW = worldW * scale;
    const sheetPxH = worldH * scale;
    const centerX = (SHEET.X_MIN + SHEET.X_MAX) * 0.5;
    const originX = boxX + boxW * 0.5 - centerX * scale;
    const originY = boxY + boxH * 0.5;
    const iceLeft = originX + SHEET.X_MIN * scale;
    const iceTop = originY - SHEET.HALF_WIDTH * scale;

    return {
      rect,
      boxX,
      boxY,
      boxW,
      boxH,
      scale,
      originX,
      originY,
      iceLeft,
      iceTop,
      iceW: sheetPxW,
      iceH: sheetPxH,
    };
  }

  computeInterpolatedView(t) {
    const fv = this.fullView;
    const p = fv.panel;
    // Smoothstep easing for cinematic zoom feel while keeping linear param monotonic
    const e = t * t * (3 - 2 * t);
    const zoom = 1 + (HOUSE_ZOOM_FACTOR - 1) * e;
    const scale = fv.scale * zoom;
    const centerX = fv.centerX + (HOUSE_FOCUS_X - fv.centerX) * e;
    const centerY = fv.centerY + (HOUSE_FOCUS_Y - fv.centerY) * e;

    const originX = p.x + p.w * 0.5 - centerX * scale;
    const originY = p.y + p.h * 0.5 - centerY * scale;
    const iceLeft = originX + SHEET.X_MIN * scale;
    const iceRight = originX + SHEET.X_MAX * scale;
    const iceTop = originY - SHEET.HALF_WIDTH * scale;
    const iceBottom = originY + SHEET.HALF_WIDTH * scale;

    return {
      panel: p,
      scale,
      zoom,
      camT: t,
      centerX,
      centerY,
      originX,
      originY,
      iceLeft,
      iceRight,
      iceTop,
      iceBottom,
      iceW: iceRight - iceLeft,
      iceH: iceBottom - iceTop,
    };
  }

  updateCamera(state) {
    const targetT = state.cameraMode === 'house' ? 1 : 0;
    const dt = this._pendingDt > 0 ? this._pendingDt : 1 / 60;
    this._pendingDt = 0;

    if (state.snapCamera || !this._cameraInitialized) {
      this.camT = targetT;
      this._cameraInitialized = true;
    } else {
      const rate = 1 - Math.exp(-8.5 * dt);
      this.camT += (targetT - this.camT) * rate;
      if (Math.abs(targetT - this.camT) < 0.002) this.camT = targetT;
    }
    this.activeView = this.computeInterpolatedView(this.camT);
  }

  /** Convert world meters (x, y) to canvas pixels in a given view. */
  worldToPx(view, wx, wy) {
    return {
      x: view.originX + wx * view.scale,
      y: view.originY + wy * view.scale,
    };
  }

  /** Convert canvas pixel coordinates to world meters (handles both active camera & corner minimap). */
  pxToWorld(px, py) {
    if (this.camT > 0.35) {
      const mm = this.minimapView;
      const r = mm.rect;
      if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) {
        return {
          x: (px - mm.originX) / mm.scale,
          y: (py - mm.originY) / mm.scale,
          inMinimap: true,
        };
      }
    }

    const v = this.activeView || this.fullView;
    const p = v.panel;
    if (px >= p.x && px <= p.x + p.w && py >= p.y && py <= p.y + p.h) {
      return {
        x: (px - v.originX) / v.scale,
        y: (py - v.originY) / v.scale,
        inMinimap: false,
      };
    }
    return null;
  }

  clearEffects() {
    this.particles = [];
    this.shockRings = [];
  }

  spawnSweepParticles(wx, wy, dirX, dirY, sweepMode, count = 2) {
    const perpX = -dirY;
    const perpY = dirX;
    const isCarve = sweepMode === 'carve';
    for (let i = 0; i < count; i++) {
      const side = (Math.random() - 0.5) * 0.48;
      const spread = (Math.random() - 0.5) * 1.25;
      this.particles.push({
        x: wx + dirX * 0.39 + perpX * side,
        y: wy + dirY * 0.39 + perpY * side,
        vx: -dirX * (0.45 + Math.random() * 0.85) + perpX * spread,
        vy: -dirY * (0.45 + Math.random() * 0.85) + perpY * spread,
        life: 0.32 + Math.random() * 0.28,
        maxLife: 0.58,
        size: 1.7 + Math.random() * 2.4,
        spark: Math.random() < 0.42,
        color: isCarve ? '#ffebb0' : '#ffffff',
        glow: isCarve ? 'rgba(248, 178, 42, 0.82)' : 'rgba(102, 218, 255, 0.88)',
      });
    }
    if (this.particles.length > 210) this.particles.splice(0, this.particles.length - 210);
  }

  spawnCollisionEffect(col) {
    const strength = Math.min(1, col.impulse / 4.4);
    this.shockRings.push({
      x: col.x,
      y: col.y,
      radius: 0.12,
      maxRadius: 0.72 + strength * 1.05,
      life: 0.44 + strength * 0.18,
      maxLife: 0.44 + strength * 0.18,
      strength,
    });

    const sparkCount = Math.round(12 + strength * 22);
    for (let i = 0; i < sparkCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.85 + Math.random() * (2.8 + strength * 2.4);
      const isGold = i % 3 === 0;
      this.particles.push({
        x: col.x,
        y: col.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.34 + Math.random() * 0.30,
        maxLife: 0.60,
        size: 2.1 + Math.random() * 2.8,
        spark: i % 2 === 0,
        color: isGold ? '#fff0b8' : '#ffffff',
        glow: isGold ? 'rgba(255, 194, 62, 0.90)' : 'rgba(148, 228, 255, 0.88)',
      });
    }
  }

  updateEffects(dt) {
    this._pendingDt += dt;

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
    }

    for (let i = this.shockRings.length - 1; i >= 0; i--) {
      const r = this.shockRings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.shockRings.splice(i, 1);
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      r.radius = 0.12 + prog * (r.maxRadius - 0.12);
    }
  }

  resolveRink(state) {
    if (state.rink && state.rink.theme) return state.rink;
    return getRinkById(state.rinkId || 'glasshouse');
  }

  /** Render the complete 1280x720 Alderglen Pavilion frame. */
  render(state) {
    const ctx = this.ctx;
    const rink = this.resolveRink(state);
    this.updateCamera(state);
    const view = this.activeView;
    const house = evaluateHouse(state.stones || []);

    ctx.save();

    // 1. Harmonized venue backdrop behind header & footer chrome
    const bgGrad = ctx.createLinearGradient(0, 0, 0, LAYOUT.HEIGHT);
    bgGrad.addColorStop(0, rink.backdropTop || '#243442');
    bgGrad.addColorStop(0.28, '#1b2630');
    bgGrad.addColorStop(1, rink.backdropBot || '#131b22');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, LAYOUT.WIDTH, LAYOUT.HEIGHT);

    // 2. Monumental Full-Width Rink Stage inside LAYOUT.SHEET_PANEL
    this.drawRinkStage(ctx, view, state, rink, house);

    ctx.restore();
  }

  drawRinkStage(ctx, view, state, rink, house) {
    const p = view.panel;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, p.h, 12);
    ctx.clip();

    // A. Themed timber deck & outer architecture borders
    this.drawVenueDeckAndEnvironment(ctx, view, state, rink);

    // B. Raised cedar/timber rink bumper frame with brass corner brackets
    const bPad = Math.round(7.5 * view.zoom);
    ctx.save();
    // Subtle grounded drop shadow beneath bumper
    ctx.fillStyle = 'rgba(8, 12, 18, 0.38)';
    ctx.beginPath();
    ctx.roundRect(view.iceLeft - bPad + 2, view.iceTop - bPad + 4, view.iceW + bPad * 2, view.iceH + bPad * 2, 9);
    ctx.fill();

    // Outer varnished bumper body
    ctx.fillStyle = rink.railColor || '#4d321e';
    ctx.beginPath();
    ctx.roundRect(view.iceLeft - bPad, view.iceTop - bPad, view.iceW + bPad * 2, view.iceH + bPad * 2, 8);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = rink.railAccent || '#dfba64';
    ctx.stroke();

    // Gleaming brass corner brackets
    this.drawBrassCorner(ctx, view.iceLeft - bPad, view.iceTop - bPad, 1, 1, rink.railAccent);
    this.drawBrassCorner(ctx, view.iceRight + bPad, view.iceTop - bPad, -1, 1, rink.railAccent);
    this.drawBrassCorner(ctx, view.iceLeft - bPad, view.iceBottom + bPad, 1, -1, rink.railAccent);
    this.drawBrassCorner(ctx, view.iceRight + bPad, view.iceBottom + bPad, -1, -1, rink.railAccent);
    ctx.restore();

    // C. Clipped Ice Sheet Surface & All Gameplay Entities
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(view.iceLeft, view.iceTop, view.iceW, view.iceH, 4);
    ctx.clip();

    this.drawIceSurface(ctx, view, state, rink);
    this.drawGlazeTrails(ctx, view, state.iceField, state.animTime || 0, state.stones || []);
    this.drawAimOrLivePaths(ctx, view, state);
    this.drawStonesAndSweepers(ctx, view, state, house);
    this.drawEffectsInView(ctx, view);
    this.drawIceAtmosphereLighting(ctx, view, state, rink);

    ctx.restore();

    // D. Compact brass sheet plaque & rail zone markers in full-sheet framing
    if (this.camT < 0.55) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - this.camT * 2.1);
      this.drawSheetPlaque(ctx, view, state, rink);
      this.drawRailZoneMarks(ctx, view, rink);
      ctx.restore();
    }

    // E. Delicate lodge falling snow specks over outer border edges
    if (rink.theme === 'lodge') {
      this.drawLodgeBorderSnowfall(ctx, view, state.animTime || 0);
    }

    // F. Corner Full-Sheet Minimap (visible when zoomed into House Close-Up)
    if (this.camT > 0.05) {
      this.drawMinimap(ctx, state, rink, house, Math.min(1, this.camT * 1.45));
    }

    // G. Non-overlapping On-Ice Tactical Storytelling Cards (Top-Left Banner + Bottom-Left Live Sweep Card)
    this.drawOnIceStoryCards(ctx, view, state, house);

    // H. Crisp outer brass-edged panel border
    ctx.strokeStyle = 'rgba(226, 190, 114, 0.52)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(p.x + 0.8, p.y + 0.8, p.w - 1.6, p.h - 1.6, 12);
    ctx.stroke();

    ctx.restore();
  }

  // =========================================================================
  // 1. FOUR BESPOKE ALPINE RINK ENVIRONMENTS
  // =========================================================================

  drawVenueDeckAndEnvironment(ctx, view, state, rink) {
    const p = view.panel;
    const theme = rink.theme || 'glasshouse';

    // Base textured timber decking
    ctx.save();
    ctx.fillStyle = theme === 'glasshouse' ? (this.timberPattern || '#c89e6a') : (this.darkTimberPattern || '#5a402d');
    ctx.fillRect(p.x, p.y, p.w, p.h);

    // Theme-specific deck tint wash & ambient depth
    if (theme === 'glasshouse') {
      const g = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
      g.addColorStop(0.0, 'rgba(34, 24, 14, 0.34)');
      g.addColorStop(0.14, 'rgba(255, 245, 214, 0.14)');
      g.addColorStop(0.5, 'rgba(255, 248, 224, 0.02)');
      g.addColorStop(0.86, 'rgba(255, 245, 214, 0.12)');
      g.addColorStop(1.0, 'rgba(30, 21, 12, 0.38)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      this.drawGlasshouseEnvironment(ctx, view, state, rink);
    } else if (theme === 'boathouse') {
      const g = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
      g.addColorStop(0.0, 'rgba(10, 24, 38, 0.42)');
      g.addColorStop(0.5, 'rgba(20, 38, 52, 0.18)');
      g.addColorStop(1.0, 'rgba(8, 20, 32, 0.46)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      this.drawBoathouseEnvironment(ctx, view, state, rink);
    } else if (theme === 'lodge') {
      const g = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
      g.addColorStop(0.0, 'rgba(22, 30, 52, 0.36)');
      g.addColorStop(0.5, 'rgba(54, 28, 12, 0.16)');
      g.addColorStop(1.0, 'rgba(18, 26, 46, 0.42)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      this.drawLodgeEnvironment(ctx, view, state, rink);
    } else {
      const g = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
      g.addColorStop(0.0, 'rgba(14, 20, 28, 0.56)');
      g.addColorStop(0.5, 'rgba(30, 22, 18, 0.24)');
      g.addColorStop(1.0, 'rgba(12, 18, 26, 0.60)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      this.drawGrandHallEnvironment(ctx, view, state, rink);
    }
    ctx.restore();
  }

  /** Theme 1: Alderglen Glasshouse — honey-birch deck, frosted skylight rafters, snow-spruce & winter fans. */
  drawGlasshouseEnvironment(ctx, view, state) {
    const p = view.panel;
    const z = view.zoom;
    const topEdge = view.iceTop - 10 * z;
    const botEdge = view.iceBottom + 10 * z;

    // Frosted alpine conservatory window strips along top & bottom perimeter
    if (topEdge > p.y + 4) {
      const sillH = Math.min(20 * z, topEdge - p.y);
      const winGrad = ctx.createLinearGradient(0, p.y, 0, p.y + sillH);
      winGrad.addColorStop(0, '#eef7fd');
      winGrad.addColorStop(0.75, '#cce4f4');
      winGrad.addColorStop(1, '#98bfd8');
      ctx.fillStyle = winGrad;
      ctx.fillRect(p.x, p.y, p.w, sillH);

      // Conservatory muntin glass frames
      ctx.fillStyle = 'rgba(72, 46, 26, 0.52)';
      for (let mx = p.x + 64; mx < p.x + p.w; mx += 96) {
        ctx.fillRect(mx, p.y, 3.5, sillH);
      }
      ctx.fillStyle = 'rgba(66, 42, 22, 0.55)';
      ctx.fillRect(p.x, p.y + sillH - 2.5, p.w, 2.5);
    }

    if (botEdge < p.y + p.h - 4) {
      const sillH = Math.min(14 * z, p.y + p.h - botEdge);
      const botY = p.y + p.h - sillH;
      ctx.fillStyle = '#d8ebf7';
      ctx.fillRect(p.x, botY, p.w, sillH);
      ctx.fillStyle = 'rgba(72, 46, 26, 0.55)';
      ctx.fillRect(p.x, botY, p.w, 2.5);
      for (let mx = p.x + 64; mx < p.x + p.w; mx += 96) {
        ctx.fillRect(mx, botY, 3.5, sillH);
      }
    }

    // Overhead honey-cedar skylight timber rafters spanning boardwalks
    const rafterStep = 148 * z;
    for (let i = 0; i < 10; i++) {
      const rx = view.iceLeft + 52 * z + i * rafterStep;
      if (rx < p.x - 24 || rx > p.x + p.w + 24) continue;
      if (topEdge > p.y) {
        ctx.fillStyle = 'rgba(62, 38, 18, 0.28)';
        ctx.fillRect(rx + 4, p.y, 12 * z, topEdge - p.y);
        ctx.fillStyle = '#6f4826';
        ctx.fillRect(rx, p.y, 11 * z, topEdge - p.y);
        ctx.fillStyle = 'rgba(244, 212, 152, 0.26)';
        ctx.fillRect(rx + 1.5, p.y, 2.5, topEdge - p.y);
      }
      if (botEdge < p.y + p.h) {
        ctx.fillStyle = 'rgba(62, 38, 18, 0.28)';
        ctx.fillRect(rx + 4, botEdge, 12 * z, p.y + p.h - botEdge);
        ctx.fillStyle = '#6f4826';
        ctx.fillRect(rx, botEdge, 11 * z, p.y + p.h - botEdge);
      }
    }

    // Cozy varnished wooden spectator benches & winter spectators in wool caps
    const benchWorldXs = [3.1, 6.3, 11.4, 14.8];
    const capColors = ['#c4363c', '#2b5f8e', '#d69924', '#2f6e56', '#724c7e', '#b9532c'];
    for (let bi = 0; bi < benchWorldXs.length; bi++) {
      const pt = this.worldToPx(view, benchWorldXs[bi], 0);
      const bw = 136 * z;
      const bh = 14 * z;

      // Top bench (comfortably above brass sheet plaque)
      const topBy = view.iceTop - 49 * z;
      if (topBy > p.y - 16 && topBy < p.y + p.h) {
        this.drawWoodenBench(ctx, pt.x - bw * 0.5, topBy, bw, bh, '#794d29', '#3b2310');
        for (let k = 0; k < 4; k++) {
          const sx = pt.x - bw * 0.36 + k * (bw * 0.24);
          this.drawOverheadSpectator(ctx, sx, topBy + bh * 0.35, 7.2 * z, capColors[(bi * 4 + k) % capColors.length], 1);
        }
      }

      // Bottom bench (comfortably below rail zone labels)
      const botBy = view.iceBottom + 34 * z;
      if (botBy > p.y - 16 && botBy < p.y + p.h) {
        this.drawWoodenBench(ctx, pt.x - bw * 0.5 + 14 * z, botBy, bw, bh, '#794d29', '#3b2310');
        for (let k = 0; k < 3; k++) {
          const sx = pt.x - bw * 0.28 + 14 * z + k * (bw * 0.28);
          this.drawOverheadSpectator(ctx, sx, botBy + bh * 0.65, 7.0 * z, capColors[(bi * 3 + k + 2) % capColors.length], -1);
        }
      }
    }

    // Lush snow-dusted alpine spruce boughs tucked along glasshouse corners & window bays
    const spruces = [
      { wx: -0.45, dy: -46, s: 1.05 },
      { wx: 0.22, dy: -56, s: 0.80 },
      { wx: 4.85, dy: -55, s: 0.88 },
      { wx: 12.55, dy: -56, s: 0.84 },
      { wx: 16.95, dy: -52, s: 0.96 },
      { wx: 17.48, dy: -42, s: 1.10 },
      { wx: -0.40, dy: 48, s: 1.00 },
      { wx: 8.65, dy: 55, s: 0.82 },
      { wx: 17.25, dy: 48, s: 1.05 },
    ];
    for (const sp of spruces) {
      const x = view.originX + sp.wx * view.scale;
      const y = (sp.dy < 0 ? view.iceTop : view.iceBottom) + sp.dy * z;
      if (x > p.x - 40 && x < p.x + p.w + 40 && y > p.y - 30 && y < p.y + p.h + 30) {
        this.drawSpruceCluster(ctx, x, y, sp.s * z, true);
      }
    }

    // Right End-Wall Conservatory vignette (prominent in 1.64x House Close-Up!)
    if (view.iceRight < p.x + p.w - 30) {
      const rx = view.iceRight + 22 * z;
      const rw = p.x + p.w - rx;
      // Frosted conservatory end-window
      ctx.fillStyle = '#dceef9';
      ctx.fillRect(p.x + p.w - 22, p.y, 22, p.h);
      ctx.fillStyle = 'rgba(72, 46, 26, 0.55)';
      ctx.fillRect(p.x + p.w - 24, p.y, 3, p.h);
      for (let my = p.y + 40; my < p.y + p.h; my += 72) {
        ctx.fillRect(p.x + p.w - 22, my, 22, 3);
      }
      // Cozy right-end conservatory timber bench & snowy dwarf spruces
      if (rw > 65) {
        const bx = rx + 24;
        this.drawWoodenBench(ctx, bx, p.y + p.h * 0.5 - 78, 22, 156, '#764b28', '#3c2412');
        this.drawSpruceCluster(ctx, bx + 48, p.y + 92, 1.25, true);
        this.drawSpruceCluster(ctx, bx + 54, p.y + p.h - 92, 1.22, true);
        this.drawSpruceCluster(ctx, bx + 62, p.y + p.h * 0.5, 0.95, true);
      }
    }

    // Spare granite stone racks neatly mounted near the left hack boardwalk
    const rackCap = state.match?.stonesPerTeam ?? 5;
    this.drawSideStoneRack(ctx, view.iceLeft + 24 * z, view.iceTop - 40 * z, 'red', state.match?.stonesLeft?.red ?? rackCap, rackCap, z);
    this.drawSideStoneRack(ctx, view.iceLeft + 24 * z, view.iceBottom + 44 * z, 'yellow', state.match?.stonesLeft?.yellow ?? rackCap, rackCap, z);
  }

  /** Theme 2: Tarnmere Boathouse — twilight alpine lake ripples, weathered dock walkways & glowing brass pier lanterns. */
  drawBoathouseEnvironment(ctx, view, state) {
    const p = view.panel;
    const z = view.zoom;
    const t = state.animTime || 0;
    const waterTopH = Math.max(0, Math.min(34 * z, view.iceTop - p.y - 36 * z));
    const waterBotH = Math.max(0, Math.min(34 * z, p.y + p.h - view.iceBottom - 36 * z));

    // Helper: twilight alpine lake water band with gentle animated ripples
    const drawLakeBand = (x, y, w, h, isTop) => {
      if (w <= 0 || h <= 0) return;
      const wg = ctx.createLinearGradient(0, y, 0, y + h);
      if (isTop) {
        wg.addColorStop(0, '#0a1c2b');
        wg.addColorStop(0.7, '#123149');
        wg.addColorStop(1, '#1a4563');
      } else {
        wg.addColorStop(0, '#1a4563');
        wg.addColorStop(0.3, '#123149');
        wg.addColorStop(1, '#091826');
      }
      ctx.fillStyle = wg;
      ctx.fillRect(x, y, w, h);

      // Animated twilight water ripples
      ctx.strokeStyle = 'rgba(148, 210, 245, 0.22)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 16; i++) {
        const rx = x + ((i * 89 + t * (12 + (i % 3) * 5)) % (w + 60)) - 30;
        const ry = y + 4 + ((i * 19) % Math.max(6, h - 8));
        const rlen = 22 + (i % 4) * 14;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.quadraticCurveTo(rx + rlen * 0.5, ry + Math.sin(t * 2.2 + i) * 1.8, rx + rlen, ry);
        ctx.stroke();
      }

      // Dock timber edge beam with thin frost snow lip
      const edgeY = isTop ? y + h - 4 : y;
      ctx.fillStyle = '#3a291d';
      ctx.fillRect(x, edgeY, w, 5);
      ctx.fillStyle = 'rgba(218, 238, 250, 0.45)';
      ctx.fillRect(x, isTop ? edgeY + 3 : edgeY, w, 1.5);
    };

    if (waterTopH > 4) drawLakeBand(p.x, p.y, p.w, waterTopH, true);
    if (waterBotH > 4) drawLakeBand(p.x, p.y + p.h - waterBotH, p.w, waterBotH, false);

    // Dock timber pilings & weathered rope railing along outer wharf edge
    const lanternWorldXs = [1.4, 5.2, 9.2, 13.0, 16.5];
    for (const wx of lanternWorldXs) {
      const lx = view.originX + wx * view.scale;
      if (lx < p.x - 40 || lx > p.x + p.w + 40) continue;

      const topLy = view.iceTop - 35 * z;
      const botLy = view.iceBottom + 35 * z;

      if (topLy > p.y - 10 && topLy < p.y + p.h) {
        this.drawPierLantern(ctx, lx, topLy, z, t, true, p.y, waterTopH);
      }
      if (botLy > p.y - 10 && botLy < p.y + p.h) {
        this.drawPierLantern(ctx, lx, botLy, z, t, false, p.y + p.h - waterBotH, waterBotH);
      }
    }

    // Crisp dark alpine pine silhouettes framing the boathouse corners
    const pines = [
      { wx: -0.5, dy: -46, s: 1.05 },
      { wx: 17.5, dy: -46, s: 1.05 },
      { wx: -0.5, dy: 48, s: 0.96 },
      { wx: 17.5, dy: 48, s: 0.98 },
    ];
    for (const pn of pines) {
      const x = view.originX + pn.wx * view.scale;
      const y = (pn.dy < 0 ? view.iceTop : view.iceBottom) + pn.dy * z;
      if (x > p.x - 36 && x < p.x + p.w + 36) {
        this.drawSpruceCluster(ctx, x, y, pn.s * z, false);
      }
    }

    // Right End-Wall Pier overlooking twilight alpine lake (visible in House Close-Up!)
    if (view.iceRight < p.x + p.w - 30) {
      const dockEnd = Math.min(p.x + p.w - 64, view.iceRight + 78 * z);
      const waterW = p.x + p.w - dockEnd;
      if (waterW > 12) {
        const wg = ctx.createLinearGradient(dockEnd, 0, p.x + p.w, 0);
        wg.addColorStop(0, '#19425f');
        wg.addColorStop(0.55, '#102b40');
        wg.addColorStop(1, '#091826');
        ctx.fillStyle = wg;
        ctx.fillRect(dockEnd, p.y, waterW, p.h);

        // Lake ripples along right edge
        ctx.strokeStyle = 'rgba(148, 212, 248, 0.24)';
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 20; i++) {
          const ry = p.y + 18 + i * 26;
          const rx = dockEnd + 10 + ((i * 23 + t * 14) % Math.max(18, waterW - 26));
          ctx.beginPath();
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx + 22, ry);
          ctx.stroke();
        }
        // Timber wharf beam
        ctx.fillStyle = '#3c2a1e';
        ctx.fillRect(dockEnd - 6, p.y, 7, p.h);
      }
      // Twin harbor pier lanterns illuminating the end-dock & casting golden water reflections
      for (const ly of [p.y + 145, p.y + p.h - 145]) {
        this.drawPierLantern(ctx, dockEnd - 18, ly, 1.25, t, false, 0, 0);
        if (waterW > 16) {
          const refl = ctx.createLinearGradient(dockEnd, ly, p.x + p.w, ly);
          refl.addColorStop(0, 'rgba(255, 206, 112, 0.42)');
          refl.addColorStop(1, 'rgba(255, 186, 82, 0.0)');
          ctx.fillStyle = refl;
          for (let r = -12; r <= 12; r += 6) {
            const wobble = Math.sin(t * 2.8 + r + ly) * 6;
            ctx.fillRect(dockEnd + 4, ly + r, Math.max(12, waterW * 0.65 + wobble), 2.5);
          }
        }
      }
    }

    const rackCap = state.match?.stonesPerTeam ?? 5;
    this.drawSideStoneRack(ctx, view.iceLeft + 24 * z, view.iceTop - 22 * z, 'red', state.match?.stonesLeft?.red ?? rackCap, rackCap, z);
    this.drawSideStoneRack(ctx, view.iceLeft + 24 * z, view.iceBottom + 33 * z, 'yellow', state.match?.stonesLeft?.yellow ?? rackCap, rackCap, z);
  }

  drawPierLantern(ctx, x, y, z, animTime, reflectTop, waterY, waterH) {
    const flicker = 0.94 + Math.sin(animTime * 4.2 + x * 0.07) * 0.06;

    // Warm golden halo spilling onto timber planks & snow
    const haloR = 54 * z * flicker;
    const halo = ctx.createRadialGradient(x, y, 2, x, y, haloR);
    halo.addColorStop(0, 'rgba(255, 224, 140, 0.44)');
    halo.addColorStop(0.38, 'rgba(255, 188, 78, 0.22)');
    halo.addColorStop(1, 'rgba(255, 168, 52, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, haloR, 0, Math.PI * 2);
    ctx.fill();

    // Shimmering vertical reflection on adjacent alpine lake water
    if (waterH > 4) {
      ctx.save();
      for (let i = 0; i < 4; i++) {
        const ry = waterY + (i + 0.5) * (waterH / 4.2);
        const rw = (18 - i * 3) * z + Math.sin(animTime * 3.4 + i + x) * 3;
        ctx.fillStyle = `rgba(255, 210, 118, ${0.34 - i * 0.06})`;
        ctx.beginPath();
        ctx.roundRect(x - rw * 0.5, ry - 1.2, rw, 2.4, 1.2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Timber piling base
    ctx.fillStyle = '#2d1f15';
    ctx.beginPath();
    ctx.arc(x, y, 7.2 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#7c5d3b';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Glowing warm brass lantern housing
    ctx.fillStyle = '#ffe9a3';
    ctx.beginPath();
    ctx.arc(x, y, 4.4 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#d49a38';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Brass cap rivet
    ctx.fillStyle = '#6c4714';
    ctx.beginPath();
    ctx.arc(x, y, 1.6 * z, 0, Math.PI * 2);
    ctx.fill();
  }

  /** Theme 3: Kestrel Ridge Lodge — snowy alpine chalets with glowing amber windows, snowbanks & stove lamps. */
  drawLodgeEnvironment(ctx, view, state) {
    const p = view.panel;
    const z = view.zoom;
    const t = state.animTime || 0;

    // Deep twilight snowbanks framing top & bottom outer edges
    const topSnowH = Math.max(0, Math.min(44 * z, view.iceTop - p.y - 26 * z));
    const botSnowH = Math.max(0, Math.min(36 * z, p.y + p.h - view.iceBottom - 30 * z));

    if (topSnowH > 4) {
      const sg = ctx.createLinearGradient(0, p.y, 0, p.y + topSnowH);
      sg.addColorStop(0, '#c8dcee');
      sg.addColorStop(0.75, '#e2eef8');
      sg.addColorStop(1, '#9ab5d1');
      ctx.fillStyle = sg;
      ctx.fillRect(p.x, p.y, p.w, topSnowH);

      // Soft undulating snowdrift edge over cabin decking
      ctx.fillStyle = '#dfecf7';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y + topSnowH - 4);
      for (let sx = p.x; sx <= p.x + p.w; sx += 44) {
        const wave = Math.sin(sx * 0.025) * 4 * z;
        ctx.lineTo(sx, p.y + topSnowH + wave);
      }
      ctx.lineTo(p.x + p.w, p.y);
      ctx.lineTo(p.x, p.y);
      ctx.closePath();
      ctx.fill();
    }

    if (botSnowH > 4) {
      const by = p.y + p.h - botSnowH;
      const sg = ctx.createLinearGradient(0, by, 0, p.y + p.h);
      sg.addColorStop(0, '#9db7d2');
      sg.addColorStop(0.28, '#dfecf8');
      sg.addColorStop(1, '#bfd4e8');
      ctx.fillStyle = sg;
      ctx.fillRect(p.x, by, p.w, botSnowH);
    }

    // Illustrated snowy alpine timber chalets with warm glowing amber cabin windows along top snowbank
    const chaletXs = [1.8, 5.7, 11.1, 15.2];
    for (let ci = 0; ci < chaletXs.length; ci++) {
      const cx = view.originX + chaletXs[ci] * view.scale;
      const cy = p.y + 22 * z;
      if (cx > p.x - 100 && cx < p.x + p.w + 100 && topSnowH > 12) {
        this.drawAlpineChalet(ctx, cx, cy, z, ci, t);
      }
    }

    // Snow-laden evergreens nestled between chalets & along bottom snowbank
    const evergreens = [
      { wx: -0.35, dy: -48, s: 1.08 },
      { wx: 3.75, dy: -52, s: 0.94 },
      { wx: 7.75, dy: -54, s: 0.88 },
      { wx: 13.15, dy: -52, s: 0.96 },
      { wx: 17.15, dy: -48, s: 1.12 },
      { wx: -0.30, dy: 48, s: 1.04 },
      { wx: 3.9, dy: 52, s: 0.92 },
      { wx: 8.4, dy: 54, s: 0.96 },
      { wx: 13.2, dy: 52, s: 0.94 },
      { wx: 17.2, dy: 48, s: 1.08 },
    ];
    for (const ev of evergreens) {
      const x = view.originX + ev.wx * view.scale;
      const y = (ev.dy < 0 ? view.iceTop : view.iceBottom) + ev.dy * z;
      if (x > p.x - 40 && x < p.x + p.w + 40 && y > p.y - 30 && y < p.y + p.h + 30) {
        this.drawSpruceCluster(ctx, x, y, ev.s * z, true);
      }
    }

    // Glowing vintage iron wood-stove lamp posts casting golden amber warmth along walkway
    const lampXs = [0.6, 4.7, 9.6, 14.1, 16.7];
    for (const wx of lampXs) {
      const lx = view.originX + wx * view.scale;
      if (lx < p.x - 30 || lx > p.x + p.w + 30) continue;
      for (const dy of [-24, 31]) {
        const ly = (dy < 0 ? view.iceTop : view.iceBottom) + dy * z;
        if (ly > p.y - 10 && ly < p.y + p.h + 10) {
          this.drawStoveLamp(ctx, lx, ly, z, t);
        }
      }
    }

    // Right End-Wall Cozy Chalet Porch (visible in House Close-Up!)
    if (view.iceRight < p.x + p.w - 30) {
      const rx = view.iceRight + 24 * z;
      // Snowbank along far right edge
      ctx.fillStyle = '#d7e6f5';
      ctx.fillRect(p.x + p.w - 48, p.y, 48, p.h);
      // Warm amber chalet windows glowing onto snow porch
      for (const wy of [p.y + 150, p.y + p.h - 150]) {
        const glow = ctx.createRadialGradient(p.x + p.w - 36, wy, 4, p.x + p.w - 36, wy, 82);
        glow.addColorStop(0, 'rgba(255, 206, 102, 0.56)');
        glow.addColorStop(0.5, 'rgba(255, 168, 60, 0.20)');
        glow.addColorStop(1, 'rgba(255, 150, 40, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(p.x + p.w - 36, wy, 82, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#4a2a16';
        ctx.fillRect(p.x + p.w - 38, wy - 36, 38, 72);
        ctx.fillStyle = '#ffcb5c';
        ctx.fillRect(p.x + p.w - 34, wy - 24, 16, 48);
      }
      this.drawSpruceCluster(ctx, rx + 42, p.y + 72, 1.25, true);
      this.drawSpruceCluster(ctx, rx + 42, p.y + p.h - 72, 1.25, true);
    }

    const rackCap = state.match?.stonesPerTeam ?? 5;
    this.drawSideStoneRack(ctx, view.iceLeft + 24 * z, view.iceTop - 22 * z, 'red', state.match?.stonesLeft?.red ?? rackCap, rackCap, z);
    this.drawSideStoneRack(ctx, view.iceLeft + 24 * z, view.iceBottom + 42 * z, 'yellow', state.match?.stonesLeft?.yellow ?? rackCap, rackCap, z);
  }

  drawAlpineChalet(ctx, cx, cy, z, idx, animTime) {
    const w = 114 * z;
    const h = 34 * z;
    const x = cx - w * 0.5;
    const y = cy - h * 0.5;

    ctx.save();
    // Warm amber window light pools spilling forward onto the snowbank & deck!
    for (const wxOff of [-w * 0.25, w * 0.25]) {
      const wx = cx + wxOff;
      const wg = ctx.createRadialGradient(wx, y + h, 2, wx, y + h + 14 * z, 36 * z);
      wg.addColorStop(0, 'rgba(255, 206, 98, 0.52)');
      wg.addColorStop(0.55, 'rgba(255, 174, 64, 0.18)');
      wg.addColorStop(1, 'rgba(255, 150, 40, 0)');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.ellipse(wx, y + h + 10 * z, 28 * z, 18 * z, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Drop shadow of chalet eaves
    ctx.fillStyle = 'rgba(22, 34, 54, 0.34)';
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 4, w, h, 4);
    ctx.fill();

    // Timber chalet facade wall peek under front snow eaves
    ctx.fillStyle = '#5c361e';
    ctx.fillRect(x + 6 * z, y + h - 7 * z, w - 12 * z, 9 * z);

    // Warm glowing amber cabin windows
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(cx - w * 0.33, y + h - 5 * z, 16 * z, 6 * z);
    ctx.fillRect(cx + w * 0.18, y + h - 5 * z, 16 * z, 6 * z);
    ctx.strokeStyle = '#4a2a14';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(cx - w * 0.33, y + h - 5 * z, 16 * z, 6 * z);
    ctx.strokeRect(cx + w * 0.18, y + h - 5 * z, 16 * z, 6 * z);

    // Snow-blanketed pitched chalet roof
    const roofGrad = ctx.createLinearGradient(0, y, 0, y + h);
    roofGrad.addColorStop(0, '#cfe1f2');
    roofGrad.addColorStop(0.48, '#f5faff');
    roofGrad.addColorStop(0.52, '#dbe9f7');
    roofGrad.addColorStop(1, '#eef6fd');
    ctx.fillStyle = roofGrad;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h - 4 * z, 4);
    ctx.fill();
    ctx.strokeStyle = '#6d472a';
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // Timber ridge beam across roof peak
    ctx.fillStyle = '#5d371d';
    ctx.fillRect(x - 2, cy - 3 * z, w + 4, 4.2 * z);

    // Stone chimney + gentle drifting hearth smoke puffs
    const chimX = x + w * (idx % 2 === 0 ? 0.76 : 0.22);
    const chimY = y + 7 * z;
    ctx.fillStyle = '#677482';
    ctx.fillRect(chimX, chimY, 10 * z, 9 * z);
    ctx.strokeStyle = '#2d3740';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(chimX, chimY, 10 * z, 9 * z);

    for (let s = 0; s < 3; s++) {
      const phase = (animTime * 0.55 + s * 0.33 + idx * 0.2) % 1;
      ctx.fillStyle = `rgba(235, 244, 252, ${(1 - phase) * 0.32})`;
      ctx.beginPath();
      ctx.arc(chimX + 5 * z + phase * 14 * z, chimY - phase * 10 * z, (3.2 + phase * 4.5) * z, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawStoveLamp(ctx, x, y, z, animTime) {
    const pulse = 0.94 + Math.sin(animTime * 5.0 + x * 0.09) * 0.06;
    const halo = ctx.createRadialGradient(x, y, 2, x, y, 36 * z * pulse);
    halo.addColorStop(0, 'rgba(255, 212, 118, 0.44)');
    halo.addColorStop(0.45, 'rgba(255, 168, 56, 0.16)');
    halo.addColorStop(1, 'rgba(255, 148, 36, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, 36 * z * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#24292e';
    ctx.beginPath();
    ctx.arc(x, y, 4.8 * z, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffdf88';
    ctx.beginPath();
    ctx.arc(x, y, 2.7 * z, 0, Math.PI * 2);
    ctx.fill();
  }

  drawLodgeBorderSnowfall(ctx, view, animTime) {
    const p = view.panel;
    ctx.save();
    for (let i = 0; i < 42; i++) {
      const seed = i * 97.31;
      const sx = p.x + ((seed * 19.7 + animTime * (12 + (i % 4) * 5)) % p.w);
      const sy = p.y + ((seed * 11.3 + animTime * (16 + (i % 3) * 7)) % p.h);
      // Keep snow specks purely in the outer lodge borders so ice clarity stays 100% razor-sharp!
      const inIceCore =
        sx > view.iceLeft + 18 &&
        sx < view.iceRight - 18 &&
        sy > view.iceTop + 16 &&
        sy < view.iceBottom - 16;
      if (inIceCore) continue;
      const r = 1.2 + (i % 3) * 0.7;
      ctx.fillStyle = `rgba(244, 250, 255, ${0.42 + (i % 4) * 0.12})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Theme 4: Cairnstone Grand Hall — deep timber rafters, festive alpine club pennants & packed gallery. */
  drawGrandHallEnvironment(ctx, view, state) {
    const p = view.panel;
    const z = view.zoom;
    const topEdge = view.iceTop - 10 * z;
    const botEdge = view.iceBottom + 10 * z;

    // Deep championship arena gallery seating risers (dark crimson & navy velvet carpet strips)
    if (topEdge > p.y + 4) {
      ctx.fillStyle = '#1b2633';
      ctx.fillRect(p.x, p.y, p.w, Math.max(0, topEdge - p.y - 16 * z));
      ctx.fillStyle = 'rgba(214, 168, 72, 0.32)';
      ctx.fillRect(p.x, topEdge - 16 * z, p.w, 2);
    }
    if (botEdge < p.y + p.h - 4) {
      ctx.fillStyle = '#1b2633';
      ctx.fillRect(p.x, botEdge + 16 * z, p.w, Math.max(0, p.y + p.h - botEdge - 16 * z));
      ctx.fillStyle = 'rgba(214, 168, 72, 0.32)';
      ctx.fillRect(p.x, botEdge + 15 * z, p.w, 2);
    }

    // Packed championship spectator gallery rows in Crimson & Ochre team colors!
    const teamCaps = ['#d82b34', '#ebb014', '#265c9c', '#f4ead8', '#c62828', '#f2b71d', '#2e7058'];
    const rowOffsetsTop = [view.iceTop - 60 * z, view.iceTop - 42 * z];
    const rowOffsetsBot = [view.iceBottom + 44 * z, view.iceBottom + 61 * z];

    const drawGalleryRow = (ry, facing, rowSeed) => {
      if (ry < p.y - 14 || ry > p.y + p.h + 14) return;
      // Grandstand bench rail
      ctx.fillStyle = '#3d281a';
      ctx.fillRect(p.x + 12, ry - 4 * z, p.w - 24, 8 * z);
      const step = 28 * z;
      let idx = 0;
      for (let sx = view.iceLeft + 156 * z; sx < view.iceRight - 14 * z; sx += step) {
        idx++;
        if (sx < p.x - 12 || sx > p.x + p.w + 12) continue;
        // Leave narrow aisle breaks every 12 seats
        if (idx % 12 === 0) continue;
        const cap = teamCaps[(idx * 3 + rowSeed) % teamCaps.length];
        this.drawOverheadSpectator(ctx, sx, ry, 6.8 * z, cap, facing);
      }
    };

    rowOffsetsTop.forEach((ry, i) => drawGalleryRow(ry, 1, i * 5));
    rowOffsetsBot.forEach((ry, i) => drawGalleryRow(ry, -1, i * 7 + 3));

    // Heavy structural dark-timber rafters framing the arena bays
    for (let i = 0; i < 9; i++) {
      const rx = view.iceLeft + 24 * z + i * 154 * z;
      if (rx < p.x - 20 || rx > p.x + p.w + 20) continue;
      ctx.fillStyle = '#2d1e14';
      if (topEdge > p.y) {
        ctx.fillRect(rx, p.y, 14 * z, topEdge - p.y);
        ctx.fillStyle = '#e5be62';
        ctx.fillRect(rx + 2, topEdge - 6 * z, 10 * z, 3);
      }
      ctx.fillStyle = '#2d1e14';
      if (botEdge < p.y + p.h) {
        ctx.fillRect(rx, botEdge, 14 * z, p.y + p.h - botEdge);
        ctx.fillStyle = '#e5be62';
        ctx.fillRect(rx + 2, botEdge + 3 * z, 10 * z, 3);
      }
    }

    // Festive colorful alpine club pennants strung along top & bottom rails!
    this.drawPennantString(ctx, view.iceLeft + 18 * z, view.iceRight - 18 * z, view.iceTop - 22 * z, z, 1, true);
    this.drawPennantString(ctx, view.iceLeft + 18 * z, view.iceRight - 18 * z, view.iceBottom + 26 * z, z, 1, false);

    // Right End-Wall Championship Grandstand (visible in House Close-Up!)
    if (view.iceRight < p.x + p.w - 30) {
      const gx = view.iceRight + 26 * z;
      ctx.fillStyle = '#18222e';
      ctx.fillRect(gx, p.y, p.x + p.w - gx, p.h);
      // Crimson & brass championship end-banner
      ctx.fillStyle = '#8e1b22';
      ctx.fillRect(gx + 6, p.y + 42, 22, p.h - 84);
      ctx.strokeStyle = '#ebc262';
      ctx.lineWidth = 2;
      ctx.strokeRect(gx + 6, p.y + 42, 22, p.h - 84);
      // Vertical grandstand spectator rows
      for (let col = 0; col < 3; col++) {
        const sx = gx + 48 + col * 28;
        if (sx > p.x + p.w - 8) break;
        for (let sy = p.y + 34; sy < p.y + p.h - 24; sy += 26) {
          this.drawOverheadSpectator(ctx, sx, sy, 6.8, teamCaps[(col * 5 + Math.round(sy / 26)) % teamCaps.length], 0);
        }
      }
    }

    const rackCap = state.match?.stonesPerTeam ?? 5;
    this.drawSideStoneRack(ctx, view.iceLeft + 24 * z, view.iceTop - 44 * z, 'red', state.match?.stonesLeft?.red ?? rackCap, rackCap, z);
    this.drawSideStoneRack(ctx, view.iceLeft + 24 * z, view.iceBottom + 46 * z, 'yellow', state.match?.stonesLeft?.yellow ?? rackCap, rackCap, z);
  }

  drawPennantString(ctx, x0, x1, y, z, dir, skipCenterPlaque = false) {
    const colors = ['#d82b34', '#ebb014', '#2262b4', '#f4ebd4', '#268462'];
    const segW = 24 * z;
    const total = Math.floor((x1 - x0) / segW);
    if (total < 2) return;

    ctx.save();
    // Main bunting cord
    ctx.strokeStyle = 'rgba(242, 214, 140, 0.72)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();

    for (let i = 0; i < total; i++) {
      const fx = x0 + i * segW;
      // Leave clean space around centered sheet plaque on top rail
      const mid = (x0 + x1) * 0.5;
      if (skipCenterPlaque && Math.abs(fx + segW * 0.5 - mid) < 175 * z) continue;
      const sag = Math.sin(((i % 6) / 6) * Math.PI) * 2.8 * z;
      ctx.fillStyle = colors[i % colors.length];
      ctx.beginPath();
      ctx.moveTo(fx + 2, y + sag);
      ctx.lineTo(fx + segW - 2, y + sag);
      ctx.lineTo(fx + segW * 0.5, y + sag + dir * 10.5 * z);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(18, 22, 28, 0.45)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
    ctx.restore();
  }

  drawWoodenBench(ctx, x, y, w, h, fill, stroke) {
    ctx.save();
    ctx.fillStyle = 'rgba(18, 12, 8, 0.30)';
    ctx.beginPath();
    ctx.roundRect(x + 2, y + 3, w, h, 4);
    ctx.fill();

    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 4);
    ctx.fill();
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.3;
    ctx.stroke();

    // Top plank highlight line
    ctx.strokeStyle = 'rgba(255, 232, 190, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 4, y + 2.5);
    ctx.lineTo(x + w - 4, y + 2.5);
    ctx.stroke();
    ctx.restore();
  }

  drawOverheadSpectator(ctx, x, y, r, capColor, faceDir) {
    ctx.save();
    // Shoulders / coat
    ctx.fillStyle = 'rgba(14, 18, 24, 0.30)';
    ctx.beginPath();
    ctx.ellipse(x + 1.2, y + 2.0, r * 1.45, r * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = capColor;
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.35, r * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(16, 20, 26, 0.52)';
    ctx.lineWidth = 1.0;
    ctx.stroke();

    // Cozy wool cap head
    ctx.fillStyle = '#f3e5cf';
    ctx.beginPath();
    ctx.arc(x, y + faceDir * r * 0.16, r * 0.68, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = capColor;
    ctx.beginPath();
    ctx.arc(x, y - faceDir * r * 0.08, r * 0.66, 0, Math.PI * 2);
    ctx.fill();

    // Cute pom-pom on wool cap
    ctx.fillStyle = '#fff7e8';
    ctx.beginPath();
    ctx.arc(x, y - faceDir * r * 0.14, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawSpruceCluster(ctx, x, y, s, snowDusted = true) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);

    // Grounded soft shadow
    ctx.fillStyle = 'rgba(12, 20, 18, 0.32)';
    ctx.beginPath();
    ctx.arc(2.5, 3.5, 19, 0, Math.PI * 2);
    ctx.fill();

    // Outer pine bough tier
    const outerNeedles = 9;
    for (let i = 0; i < outerNeedles; i++) {
      const a = (i / outerNeedles) * Math.PI * 2 + 0.15;
      ctx.fillStyle = i % 2 === 0 ? '#1f4936' : '#2d6249';
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * 10.5, Math.sin(a) * 10.5, 10.5, 5.4, a, 0, Math.PI * 2);
      ctx.fill();
    }

    // Inner bright needle crown
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      ctx.fillStyle = '#3c7a5c';
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * 5.2, Math.sin(a) * 5.2, 6.8, 3.6, a, 0, Math.PI * 2);
      ctx.fill();
    }

    // Alpine snow dusting on top crown
    if (snowDusted) {
      ctx.fillStyle = 'rgba(242, 249, 255, 0.90)';
      ctx.beginPath();
      ctx.arc(-2.2, -2.0, 6.2, 0, Math.PI * 2);
      ctx.arc(4.8, 1.2, 4.2, 0, Math.PI * 2);
      ctx.arc(-5.5, 3.6, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawSideStoneRack(ctx, x, y, team, count, capacity = 5, z = 1) {
    const teamInfo = TEAMS[team];
    const slots = Math.max(4, Math.min(6, capacity));
    const w = (16 + slots * 17.5) * z;
    const h = 19 * z;
    ctx.save();
    ctx.fillStyle = 'rgba(24, 18, 14, 0.78)';
    ctx.beginPath();
    ctx.roundRect(x - 8 * z, y - h * 0.5, w, h, 5 * z);
    ctx.fill();
    ctx.strokeStyle = 'rgba(224, 184, 98, 0.62)';
    ctx.lineWidth = 1.1;
    ctx.stroke();

    for (let i = 0; i < slots; i++) {
      const cx = x + 3 * z + i * 17.5 * z;
      ctx.beginPath();
      ctx.arc(cx, y, 6.0 * z, 0, Math.PI * 2);
      if (i < count) {
        ctx.fillStyle = teamInfo.primary;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#dde5ec';
        ctx.stroke();
        // Tiny handle dot
        ctx.fillStyle = '#f6e19b';
        ctx.beginPath();
        ctx.arc(cx, y, 1.8 * z, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawBrassCorner(ctx, x, y, sx, sy, accent = '#ebd07c') {
    ctx.save();
    ctx.strokeStyle = accent || '#ebd07c';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(x, y + sy * 18);
    ctx.lineTo(x, y);
    ctx.lineTo(x + sx * 18, y);
    ctx.stroke();
    ctx.restore();
  }

  drawSheetPlaque(ctx, view, state, rink) {
    const iceCond = ICE_CONDITIONS[state.iceCondition] ?? ICE_CONDITIONS.club;
    const fgzActive = (state.match?.shotsPlayedInEnd ?? 0) < (state.match?.fgzStones ?? 4);
    const label = `${rink.sheetTag || 'SHEET A · ALDERGLEN'} · ${iceCond.name.toUpperCase()}${fgzActive ? ' · FGZ' : ''}`;

    ctx.save();
    ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
    const textW = ctx.measureText(label).width;
    const plaqueW = Math.min(460, Math.max(290, textW + 28));
    const plaqueH = 21;
    const px = view.iceLeft + view.iceW * 0.5 - plaqueW * 0.5;
    const py = view.iceTop - 30;

    ctx.fillStyle = '#241c17';
    ctx.beginPath();
    ctx.roundRect(px, py, plaqueW, plaqueH, 5);
    ctx.fill();
    ctx.strokeStyle = rink.railAccent || '#dcb45c';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Brass rivets on left & right of plaque
    ctx.fillStyle = '#e7c676';
    ctx.beginPath();
    ctx.arc(px + 8, py + plaqueH * 0.5, 1.8, 0, Math.PI * 2);
    ctx.arc(px + plaqueW - 8, py + plaqueH * 0.5, 1.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f6e2ab';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + plaqueW * 0.5, py + plaqueH * 0.5 + 0.5);
    ctx.restore();
  }

  drawRailZoneMarks(ctx, view, rink) {
    const isLightDeck = rink.theme === 'glasshouse';
    ctx.save();
    ctx.font = '800 9.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isLightDeck ? 'rgba(48, 28, 12, 0.86)' : 'rgba(235, 224, 198, 0.82)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const marks = [
      { x: SHEET.HACK_X, label: 'HACK' },
      { x: SHEET.NEAR_HOG_X, label: 'NEAR HOG' },
      { x: SHEET.FAR_HOG_X, label: 'FAR HOG' },
      { x: (SHEET.FAR_HOG_X + SHEET.TEE_X - SHEET.R_12) * 0.5, label: 'GUARD ZONE' },
      { x: SHEET.TEE_X, label: 'TEE / BUTTON' },
      { x: SHEET.BACK_LINE_X, label: 'BACK' },
    ];
    const y = view.iceBottom + 16;
    for (const m of marks) {
      const pt = this.worldToPx(view, m.x, 0);
      ctx.fillText(m.label, pt.x, y);
    }
    ctx.restore();
  }

  // =========================================================================
  // 2. ICE SURFACE, SUN BANDS, HOUSE RINGS & REGULATION LINES
  // =========================================================================

  drawIceSurface(ctx, view, state, rink) {
    const left = this.worldToPx(view, SHEET.X_MIN, -SHEET.HALF_WIDTH);
    const right = this.worldToPx(view, SHEET.X_MAX, SHEET.HALF_WIDTH);
    const w = right.x - left.x;
    const h = right.y - left.y;
    const isZoomed = view.zoom > 1.25;

    // 1. Seamless micro-pebbled glacial ice base
    ctx.fillStyle = this.icePattern || PALETTE.iceBase;
    ctx.fillRect(left.x, left.y, w, h);

    // Subtle venue-specific ice tint glaze
    if (rink.iceTint) {
      ctx.save();
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = rink.iceTint;
      ctx.fillRect(left.x, left.y, w, h);
      ctx.restore();
    }

    // Cool glacial frost depth shading along top & bottom sideboards
    const sideGrad = ctx.createLinearGradient(0, left.y, 0, right.y);
    sideGrad.addColorStop(0.0, 'rgba(116, 168, 206, 0.30)');
    sideGrad.addColorStop(0.11, 'rgba(255, 255, 255, 0.05)');
    sideGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.16)');
    sideGrad.addColorStop(0.89, 'rgba(255, 255, 255, 0.05)');
    sideGrad.addColorStop(1.0, 'rgba(116, 168, 206, 0.30)');
    ctx.fillStyle = sideGrad;
    ctx.fillRect(left.x, left.y, w, h);

    // 2. Subtle sunlit skylight thaw bands (state.rink.sunBands) — visually reveals faster glide lanes!
    if (rink.sunBands && rink.sunBands.length > 0) {
      for (const band of rink.sunBands) {
        const b0 = this.worldToPx(view, band.x0, -SHEET.HALF_WIDTH);
        const b1 = this.worldToPx(view, band.x1, SHEET.HALF_WIDTH);
        const bw = b1.x - b0.x;
        const bh = b1.y - b0.y;

        ctx.save();
        const sg = ctx.createLinearGradient(b0.x, b0.y, b1.x, b0.y);
        sg.addColorStop(0.0, 'rgba(255, 240, 192, 0.0)');
        sg.addColorStop(0.18, 'rgba(255, 244, 202, 0.22)');
        sg.addColorStop(0.50, 'rgba(255, 249, 224, 0.32)');
        sg.addColorStop(0.82, 'rgba(255, 244, 202, 0.22)');
        sg.addColorStop(1.0, 'rgba(255, 240, 192, 0.0)');
        ctx.fillStyle = sg;
        ctx.fillRect(b0.x, b0.y, bw, bh);

        // Discreet micro-sheen label tucked cleanly along top or bottom sideboard (never clashing with FGZ or cards)
        if (!isZoomed) {
          ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
          ctx.fillStyle = 'rgba(154, 108, 32, 0.58)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const pct = Math.round((band.glideBonus || 0.05) * 100);
          const tagY = band.x0 < SHEET.FAR_HOG_X ? b0.y + 10 : b1.y - 10;
          ctx.fillText(`☀ SUN BAND +${pct}% GLIDE`, b0.x + bw * 0.5, tagY);
        }
        ctx.restore();
      }
    }

    // 3. Active Free Guard Zone frost-mint shading (between far hog & tee, outside 12-ft house)
    const fgzActive = (state.match?.shotsPlayedInEnd ?? 0) < (state.match?.fgzStones ?? 4);
    if (fgzActive) {
      const fgzL = this.worldToPx(view, SHEET.FAR_HOG_X, -SHEET.HALF_WIDTH);
      const fgzR = this.worldToPx(view, SHEET.TEE_X, SHEET.HALF_WIDTH);
      const tee = this.worldToPx(view, SHEET.TEE_X, SHEET.TEE_Y);

      ctx.save();
      ctx.beginPath();
      ctx.rect(fgzL.x, fgzL.y, fgzR.x - fgzL.x, fgzR.y - fgzL.y);
      // Punch out the 12-foot house circle using even-odd fill so FGZ tint stays strictly outside the house!
      ctx.arc(tee.x, tee.y, SHEET.R_12 * view.scale, 0, Math.PI * 2, true);
      ctx.fillStyle = 'rgba(42, 162, 128, 0.085)';
      ctx.fill('evenodd');

      if (!isZoomed) {
        ctx.font = '800 9.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = 'rgba(20, 114, 86, 0.62)';
        ctx.textAlign = 'center';
        const fgMid = this.worldToPx(view, (SHEET.FAR_HOG_X + SHEET.TEE_X - SHEET.R_12) * 0.5, -SHEET.HALF_WIDTH + 0.30);
        ctx.fillText('FREE GUARD ZONE', fgMid.x, fgMid.y);
      }
      ctx.restore();
    }

    // 4. Subtle under-ice club compass medallion watermark mid-sheet
    if (!isZoomed) {
      const wm = this.worldToPx(view, 6.25, 0);
      ctx.save();
      ctx.globalAlpha = 0.12;
      ctx.strokeStyle = '#1b4f7c';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(wm.x, wm.y, 48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(wm.x, wm.y, 37, 0, Math.PI * 2);
      ctx.stroke();

      // Compass cross ticks
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(wm.x + Math.cos(a) * 37, wm.y + Math.sin(a) * 37);
        ctx.lineTo(wm.x + Math.cos(a) * 48, wm.y + Math.sin(a) * 48);
        ctx.stroke();
      }
      ctx.font = '800 11px Georgia, serif';
      ctx.fillStyle = '#17436b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((rink.shortName || 'ALDERGLEN').slice(0, 12), wm.x, wm.y - 6);
      ctx.font = '700 8.5px Georgia, serif';
      ctx.fillText('EST. 1924', wm.x, wm.y + 8);
      ctx.restore();
    }

    // 5. Classic Concentric Under-Ice House Rings (12-ft Crimson, 8-ft Snow White, 4-ft Royal Cobalt, Crisp Button)
    const tee = this.worldToPx(view, SHEET.TEE_X, SHEET.TEE_Y);
    const outerCol = rink.ringOuter || PALETTE.ringRed;
    const innerCol = rink.ringInner || PALETTE.ringBlue;

    const rings = [
      { r: SHEET.R_12, fill: outerCol, alpha: 0.87, stroke: 'rgba(110, 18, 24, 0.45)' },
      { r: SHEET.R_8, fill: '#f5fbff', alpha: 0.95, stroke: 'rgba(38, 82, 126, 0.28)' },
      { r: SHEET.R_4, fill: innerCol, alpha: 0.90, stroke: 'rgba(14, 48, 104, 0.45)' },
      { r: SHEET.R_BUTTON, fill: '#fbfdff', alpha: 0.98, stroke: 'rgba(20, 56, 98, 0.62)' },
    ];
    for (const rg of rings) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(tee.x, tee.y, rg.r * view.scale, 0, Math.PI * 2);
      ctx.globalAlpha = rg.alpha;
      ctx.fillStyle = rg.fill;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.lineWidth = isZoomed ? 2.0 : 1.3;
      ctx.strokeStyle = rg.stroke;
      ctx.stroke();
      ctx.restore();
    }

    // Subtle frosty ice-glaze specular over painted rings so they feel truly frozen beneath clear ice
    const ringGlaze = ctx.createRadialGradient(
      tee.x - SHEET.R_12 * view.scale * 0.3,
      tee.y - SHEET.R_12 * view.scale * 0.35,
      8,
      tee.x,
      tee.y,
      SHEET.R_12 * view.scale,
    );
    ringGlaze.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    ringGlaze.addColorStop(0.65, 'rgba(255, 255, 255, 0.03)');
    ringGlaze.addColorStop(1, 'rgba(195, 228, 248, 0.08)');
    ctx.fillStyle = ringGlaze;
    ctx.beginPath();
    ctx.arc(tee.x, tee.y, SHEET.R_12 * view.scale, 0, Math.PI * 2);
    ctx.fill();

    // Brass pin crosshair on exact button center
    ctx.fillStyle = '#c58c24';
    ctx.beginPath();
    ctx.arc(tee.x, tee.y, isZoomed ? 3.8 : 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#6c490b';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 6. Painted regulation lines frozen beneath ice
    const drawVLine = (wx, color, width, dash = []) => {
      const top = this.worldToPx(view, wx, -SHEET.HALF_WIDTH);
      const bot = this.worldToPx(view, wx, SHEET.HALF_WIDTH);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(bot.x, bot.y);
      ctx.stroke();
      ctx.restore();
    };

    // Center line
    const clL = this.worldToPx(view, SHEET.HACK_X, 0);
    const clR = this.worldToPx(view, SHEET.BACK_LINE_X, 0);
    ctx.strokeStyle = PALETTE.lineInk;
    ctx.lineWidth = isZoomed ? 1.6 : 1.15;
    ctx.beginPath();
    ctx.moveTo(clL.x, clL.y);
    ctx.lineTo(clR.x, clR.y);
    ctx.stroke();

    // Hog lines (bold crimson)
    drawVLine(SHEET.NEAR_HOG_X, PALETTE.hogInk, 4.4 * Math.sqrt(view.zoom));
    drawVLine(SHEET.FAR_HOG_X, PALETTE.hogInk, 4.6 * Math.sqrt(view.zoom));
    // Tee line & Back line
    drawVLine(SHEET.TEE_X, PALETTE.lineInk, isZoomed ? 1.6 : 1.15);
    drawVLine(SHEET.BACK_LINE_X, 'rgba(34, 62, 92, 0.74)', isZoomed ? 2.4 : 1.7);

    // Hack rubber footholds near left end
    const hack = this.worldToPx(view, SHEET.HACK_X, 0);
    if (hack.x > view.panel.x - 20) {
      ctx.fillStyle = '#28333d';
      ctx.beginPath();
      ctx.roundRect(hack.x - 6, hack.y - 13, 9, 8, 2);
      ctx.roundRect(hack.x - 6, hack.y + 5, 9, 8, 2);
      ctx.fill();
      ctx.strokeStyle = '#6c7e8d';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // =========================================================================
  // 3. ORGANIC CRYSTALLINE BRUSH TRAILS & PERSISTENT GLAZE LANES
  // =========================================================================

  drawGlazeTrails(ctx, view, iceField, animTime, stones) {
    if (!iceField || !iceField.trails || iceField.trails.length === 0) return;
    const z = view.zoom;
    ctx.save();

    let bestAgedTrail = null;
    for (const trail of iceField.trails) {
      const pts = trail.points;
      if (!pts || pts.length < 2) continue;

      const isCurrent = trail === iceField.activeTrail;
      const ageFade = isCurrent ? 1.0 : Math.max(0.42, 0.78 - trail.endAge * 0.10);
      const hasCarve = pts.some((pt) => pt.mode === 'carve');

      if (!isCurrent && pts.length >= 8 && (!bestAgedTrail || pts.length > bestAgedTrail.points.length)) {
        bestAgedTrail = trail;
      }

      // Convert points once for smooth spline rendering
      const sPts = pts.map((pt) => {
        const p = this.worldToPx(view, pt.x, pt.y);
        return { x: p.x, y: p.y, dirX: pt.dirX, dirY: pt.dirY, intensity: pt.intensity, mode: pt.mode };
      });

      const strokeSmoothSpline = (points) => {
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        for (let i = 1; i < points.length - 1; i++) {
          const mx = (points[i].x + points[i + 1].x) * 0.5;
          const my = (points[i].y + points[i + 1].y) * 0.5;
          ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
        }
        const last = points[points.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.stroke();
      };

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Layer 1: Wide soft luminous glacial-blue (or amber-tinted Carve) melt halo
      ctx.strokeStyle = hasCarve
        ? `rgba(242, 174, 48, ${(isCurrent ? 0.22 : 0.14) * ageFade})`
        : `rgba(56, 186, 246, ${(isCurrent ? 0.24 : 0.16) * ageFade})`;
      ctx.lineWidth = (isCurrent ? 27 : 22) * z;
      strokeSmoothSpline(sPts);

      // Layer 2: Mid translucent aqua wet-ice melt ribbon
      ctx.strokeStyle = hasCarve
        ? `rgba(255, 214, 122, ${(isCurrent ? 0.34 : 0.22) * ageFade})`
        : `rgba(116, 214, 255, ${(isCurrent ? 0.36 : 0.24) * ageFade})`;
      ctx.lineWidth = (isCurrent ? 16 : 13) * z;
      strokeSmoothSpline(sPts);

      // Layer 3: Shimmering white specular glassy frost center
      ctx.strokeStyle = `rgba(250, 254, 255, ${(isCurrent ? 0.72 : 0.54) * ageFade})`;
      ctx.lineWidth = (isCurrent ? 8.2 : 6.2) * z;
      strokeSmoothSpline(sPts);

      // Layer 4: Organic curved criss-cross broom-bristle strokes (fluid S-ribbons, ZERO rigid ladder look!)
      const drawOrganicRibbon = (freq, phase, ampScale, color, width) => {
        ctx.beginPath();
        let lastRx = sPts[0].x;
        let lastRy = sPts[0].y;
        for (let i = 0; i < sPts.length; i++) {
          const pt = sPts[i];
          const perpX = -pt.dirY;
          const perpY = pt.dirX;
          const env = Math.min(1, i / 3, (sPts.length - 1 - i) / 3);
          const wobble = Math.sin(i * freq + phase) * 0.75 + Math.sin(i * freq * 0.47 + phase * 1.7) * 0.25;
          const amp = ampScale * z * (0.45 + pt.intensity * 0.55) * env;
          const rx = pt.x + perpX * wobble * amp;
          const ry = pt.y + perpY * wobble * amp;
          if (i === 0) {
            ctx.moveTo(rx, ry);
          } else {
            ctx.quadraticCurveTo(lastRx, lastRy, (lastRx + rx) * 0.5, (lastRy + ry) * 0.5);
          }
          lastRx = rx;
          lastRy = ry;
        }
        ctx.lineTo(lastRx, lastRy);
        ctx.strokeStyle = color;
        ctx.lineWidth = width * z;
        ctx.stroke();
      };

      drawOrganicRibbon(
        1.18,
        0.3,
        7.8,
        hasCarve ? `rgba(228, 146, 20, ${0.46 * ageFade})` : `rgba(28, 152, 224, ${0.44 * ageFade})`,
        2.1,
      );
      drawOrganicRibbon(1.24, 2.35, 6.4, `rgba(255, 255, 255, ${0.76 * ageFade})`, 1.4);
      drawOrganicRibbon(
        0.86,
        4.1,
        5.2,
        hasCarve ? `rgba(255, 224, 140, ${0.52 * ageFade})` : `rgba(148, 226, 255, ${0.56 * ageFade})`,
        1.15,
      );

      // Layer 5: Sparkling crystalline ice glints scattered organically along polished ribbon
      const glintStride = Math.max(3, Math.floor(sPts.length / 11));
      for (let i = 2; i < sPts.length - 1; i += glintStride) {
        const pt = sPts[i];
        const perpX = -pt.dirY;
        const perpY = pt.dirX;
        const side = ((i * 37) % 11) / 11 - 0.5;
        const gx = pt.x + perpX * side * 12 * z;
        const gy = pt.y + perpY * side * 12 * z;
        const twinkle = 0.45 + 0.55 * Math.sin(animTime * 4.5 + i * 1.9);
        const gr = (2.1 + (i % 3) * 0.9) * z * twinkle;
        ctx.save();
        ctx.translate(gx, gy);
        ctx.fillStyle = `rgba(255, 255, 255, ${0.88 * ageFade * twinkle})`;
        ctx.beginPath();
        ctx.moveTo(0, -gr * 1.35);
        ctx.lineTo(gr * 0.32, -gr * 0.32);
        ctx.lineTo(gr * 1.35, 0);
        ctx.lineTo(gr * 0.32, gr * 0.32);
        ctx.lineTo(0, gr * 1.35);
        ctx.lineTo(-gr * 0.32, gr * 0.32);
        ctx.lineTo(-gr * 1.35, 0);
        ctx.lineTo(-gr * 0.32, -gr * 0.32);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Discreet persistent "GLAZE LANE" micro-tag on strongest earlier polished track (only if clear of stones & house)
    if (bestAgedTrail && this.camT < 0.4) {
      const midIdx = Math.floor(bestAgedTrail.points.length * 0.42);
      const midPt = bestAgedTrail.points[midIdx];
      if (midPt && midPt.x > SHEET.NEAR_HOG_X + 1.0 && midPt.x < SHEET.TEE_X - SHEET.R_12 - 0.8) {
        const clearOfStones = stones.every((s) => !s.active || Math.hypot(s.x - midPt.x, s.y - midPt.y) > 1.25);
        if (clearOfStones) {
          const mp = this.worldToPx(view, midPt.x, midPt.y);
          const py = mp.y + (midPt.y >= 0 ? 15 : -15);
          ctx.fillStyle = 'rgba(20, 74, 112, 0.72)';
          ctx.beginPath();
          ctx.roundRect(mp.x - 36, py - 7, 72, 14, 7);
          ctx.fill();
          ctx.strokeStyle = 'rgba(138, 220, 255, 0.55)';
          ctx.lineWidth = 0.9;
          ctx.stroke();
          ctx.font = '800 8px "Segoe UI", system-ui, sans-serif';
          ctx.fillStyle = '#dff5ff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('GLAZE LANE', mp.x, py + 0.5);
        }
      }
    }

    ctx.restore();
  }

  // =========================================================================
  // 4. 3-WAY AIM CURVES & LIVE NO-SWEEP VS SWEEP-NOW DIVERGENCE
  // =========================================================================

  drawAimOrLivePaths(ctx, view, state) {
    const z = view.zoom;
    ctx.save();

    // A. AIM PHASE: 3-Way Trajectory Preview (Unswept Curl + Cyan Carry Sweep + Faint Amber Carve Curl)
    if (state.phase === 'AIM' && state.aimPreview) {
      const { unswept, swept, carved } = state.aimPreview;
      const turnTeam = state.match?.currentTurn || 'red';
      const teamColor = TEAMS[turnTeam].primary;

      const traceCurve = (pts) => {
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
          const p = this.worldToPx(view, pts[i].x, pts[i].y);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      };

      // 1. Faint warm amber Carve Curl arc (shows late-break sharp hook option)
      if (carved && carved.points && carved.points.length > 1) {
        ctx.strokeStyle = 'rgba(226, 152, 22, 0.44)';
        ctx.lineWidth = 2.0 * z;
        ctx.setLineDash([4 * z, 5 * z]);
        traceCurve(carved.points);
        ctx.setLineDash([]);

        const cEnd = this.worldToPx(view, carved.endX, carved.endY);
        ctx.beginPath();
        ctx.arc(cEnd.x, cEnd.y, SHEET.STONE_R * view.scale * 0.86, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(226, 152, 22, 0.46)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([3, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 2. Translucent glowing cyan Carry Sweep curve (shows straighter carry distance!)
      if (swept && swept.points && swept.points.length > 1) {
        ctx.strokeStyle = 'rgba(18, 166, 238, 0.24)';
        ctx.lineWidth = 5.4 * z;
        traceCurve(swept.points);

        ctx.strokeStyle = 'rgba(14, 154, 228, 0.72)';
        ctx.lineWidth = 2.4 * z;
        ctx.setLineDash([7 * z, 5 * z]);
        traceCurve(swept.points);
        ctx.setLineDash([]);

        const sEnd = this.worldToPx(view, swept.endX, swept.endY);
        ctx.beginPath();
        ctx.arc(sEnd.x, sEnd.y, SHEET.STONE_R * view.scale, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(24, 174, 242, 0.10)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(16, 158, 232, 0.72)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 3. Natural Unswept Curl curve (high-contrast team-colored dotted curve with white under-casing)
      if (unswept && unswept.points && unswept.points.length > 1) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = 4.6 * z;
        ctx.setLineDash([9 * z, 6 * z]);
        traceCurve(unswept.points);

        ctx.strokeStyle = teamColor;
        ctx.lineWidth = 2.8 * z;
        traceCurve(unswept.points);
        ctx.setLineDash([]);

        // Landing ghost stone ring
        const endPt = this.worldToPx(view, unswept.endX, unswept.endY);
        const rad = SHEET.STONE_R * view.scale;
        ctx.beginPath();
        ctx.arc(endPt.x, endPt.y, rad, 0, Math.PI * 2);
        ctx.fillStyle = turnTeam === 'red' ? 'rgba(216, 43, 52, 0.18)' : 'rgba(235, 176, 20, 0.22)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 3.2;
        ctx.stroke();
        ctx.strokeStyle = teamColor;
        ctx.lineWidth = 2.0;
        ctx.stroke();

        // 4. Crimson deflection impact arrow on hits!
        if (unswept.firstHit) {
          const hit = unswept.firstHit;
          const tPt = this.worldToPx(view, hit.targetX, hit.targetY);
          const arrowLen = Math.min(2.35, Math.max(0.75, hit.speed * 0.35)) * view.scale;
          const ax = tPt.x + hit.nx * arrowLen;
          const ay = tPt.y + hit.ny * arrowLen;
          const ang = Math.atan2(hit.ny, hit.nx);

          // White outline casing under crimson arrow so it pops against dark rings
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
          ctx.lineWidth = 5.4 * Math.sqrt(z);
          ctx.beginPath();
          ctx.moveTo(tPt.x, tPt.y);
          ctx.lineTo(ax, ay);
          ctx.stroke();

          ctx.strokeStyle = '#d92626';
          ctx.lineWidth = 3.0 * Math.sqrt(z);
          ctx.beginPath();
          ctx.moveTo(tPt.x, tPt.y);
          ctx.lineTo(ax, ay);
          ctx.stroke();

          // Crisp arrowhead
          const headLen = 11 * Math.sqrt(z);
          ctx.fillStyle = '#d92626';
          ctx.beginPath();
          ctx.moveTo(ax + Math.cos(ang) * 2, ay + Math.sin(ang) * 2);
          ctx.lineTo(ax - Math.cos(ang - 0.48) * headLen, ay - Math.sin(ang - 0.48) * headLen);
          ctx.lineTo(ax - Math.cos(ang + 0.48) * headLen, ay - Math.sin(ang + 0.48) * headLen);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          // Impact contact highlight ring
          const cPt = this.worldToPx(view, (hit.x + hit.targetX) * 0.5, (hit.y + hit.targetY) * 0.5);
          ctx.fillStyle = '#ffe588';
          ctx.beginPath();
          ctx.arc(cPt.x, cPt.y, 4.2 * Math.sqrt(z), 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#b91c1c';
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }

        // 5. Skip's Animated Broom Reticle at landing target
        this.drawSkipBroomReticle(ctx, endPt.x, endPt.y, state.aim?.turn ?? 1, z, state.animTime || 0);
      }
    }

    // B. DELIVER PHASE: Moving stone trace + Live NO SWEEP vs SWEEP NOW divergence!
    if (state.phase === 'DELIVER' && state.activeStone && state.activeStone.active) {
      const st = state.activeStone;
      const spd = Math.hypot(st.vx, st.vy);

      // Subtle motion path behind moving stone
      if (st.path && st.path.length > 1) {
        ctx.beginPath();
        for (let i = 0; i < st.path.length; i++) {
          const p = this.worldToPx(view, st.path[i].x, st.path[i].y);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = st.team === 'red' ? 'rgba(216, 43, 52, 0.34)' : 'rgba(226, 160, 14, 0.40)';
        ctx.lineWidth = 3.2 * z;
        ctx.stroke();
      }

      // High-velocity frost wake streaks for heavy Takeouts / Peels!
      if (spd > 5.4) {
        const dx = st.vx / spd;
        const dy = st.vy / spd;
        const px = -dy;
        const py = dx;
        const stPt = this.worldToPx(view, st.x, st.y);
        const wakeLen = Math.min(48, (spd - 4.8) * 14) * z;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
        ctx.lineWidth = 1.8 * z;
        for (const off of [-0.18, 0, 0.18]) {
          const sx = stPt.x + px * off * view.scale - dx * SHEET.STONE_R * view.scale;
          const sy = stPt.y + py * off * view.scale - dy * SHEET.STONE_R * view.scale;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - dx * wakeLen * (off === 0 ? 1 : 0.72), sy - dy * wakeLen * (off === 0 ? 1 : 0.72));
          ctx.stroke();
        }
      }

      // Live NO SWEEP vs SWEEP NOW on-ice curves
      if (state.liveFinish && !st.hitAny) {
        const { coast, active } = state.liveFinish;
        const placedPills = [];

        // 1. Dashed dark-blue NO SWEEP curve & ghost circle
        if (coast && coast.points && coast.points.length > 1) {
          ctx.beginPath();
          for (let i = 0; i < coast.points.length; i++) {
            const p = this.worldToPx(view, coast.points[i].x, coast.points[i].y);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
          ctx.lineWidth = 3.8 * z;
          ctx.setLineDash([6 * z, 5 * z]);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(26, 62, 98, 0.78)';
          ctx.lineWidth = 2.1 * z;
          ctx.stroke();
          ctx.setLineDash([]);

          const cEnd = this.worldToPx(view, coast.endX, coast.endY);
          const rad = SHEET.STONE_R * view.scale;
          ctx.beginPath();
          ctx.arc(cEnd.x, cEnd.y, rad * 0.94, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(26, 62, 98, 0.10)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(26, 62, 98, 0.78)';
          ctx.lineWidth = 1.9;
          ctx.setLineDash([4, 3]);
          ctx.stroke();
          ctx.setLineDash([]);

          // Compact non-overlapping "NO SWEEP" pill when sweeping visibly alters finish
          if (state.sweepIntensity > 0.05 && Math.hypot(active.endX - coast.endX, active.endY - coast.endY) > 0.22) {
            const pill = this.placeNonOverlappingPill(
              view,
              cEnd.x,
              cEnd.y,
              rad,
              64,
              16,
              state.stones || [],
              placedPills,
              active ? [this.worldToPx(view, active.endX, active.endY)] : [],
            );
            placedPills.push(pill);

            ctx.fillStyle = 'rgba(20, 42, 66, 0.90)';
            ctx.beginPath();
            ctx.roundRect(pill.x - pill.w * 0.5, pill.y - pill.h * 0.5, pill.w, pill.h, 5);
            ctx.fill();
            ctx.strokeStyle = 'rgba(182, 214, 240, 0.75)';
            ctx.lineWidth = 1.0;
            ctx.stroke();
            ctx.font = '800 8.5px "Segoe UI", system-ui, sans-serif';
            ctx.fillStyle = '#e8f4ff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('NO SWEEP', pill.x, pill.y + 0.5);
          }
        }

        // 2. Solid bright glowing cyan (Carry) or gold (Carve) SWEEP NOW curve & target circle!
        if (state.sweepIntensity > 0.05 && active && active.points && active.points.length > 1) {
          const isCarve = state.sweepMode === 'carve';
          const traceActive = () => {
            ctx.beginPath();
            for (let i = 0; i < active.points.length; i++) {
              const p = this.worldToPx(view, active.points[i].x, active.points[i].y);
              if (i === 0) ctx.moveTo(p.x, p.y);
              else ctx.lineTo(p.x, p.y);
            }
            ctx.stroke();
          };

          // Outer luminous glow
          ctx.strokeStyle = isCarve ? 'rgba(245, 174, 34, 0.34)' : 'rgba(22, 184, 250, 0.34)';
          ctx.lineWidth = 7.2 * z;
          traceActive();

          // Crisp solid core line
          ctx.strokeStyle = isCarve ? '#f59e0b' : '#0ea5e9';
          ctx.lineWidth = 2.9 * z;
          traceActive();

          // Target circle at projected swept landing spot
          const aEnd = this.worldToPx(view, active.endX, active.endY);
          const rad = SHEET.STONE_R * view.scale;
          ctx.beginPath();
          ctx.arc(aEnd.x, aEnd.y, rad, 0, Math.PI * 2);
          ctx.fillStyle = isCarve ? 'rgba(245, 158, 11, 0.16)' : 'rgba(14, 165, 233, 0.16)';
          ctx.fill();
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 3.2;
          ctx.stroke();
          ctx.strokeStyle = isCarve ? '#f59e0b' : '#0ea5e9';
          ctx.lineWidth = 2.1;
          ctx.stroke();

          // Compact non-overlapping SWEEP NOW / CARVE pill
          if (coast && Math.hypot(active.endX - coast.endX, active.endY - coast.endY) > 0.22) {
            const label = isCarve ? 'CARVE' : 'SWEEP NOW';
            const pw = isCarve ? 48 : 68;
            const pill = this.placeNonOverlappingPill(
              view,
              aEnd.x,
              aEnd.y,
              rad,
              pw,
              16,
              state.stones || [],
              placedPills,
              [this.worldToPx(view, coast.endX, coast.endY)],
            );
            placedPills.push(pill);

            ctx.fillStyle = isCarve ? 'rgba(146, 82, 6, 0.94)' : 'rgba(8, 92, 146, 0.94)';
            ctx.beginPath();
            ctx.roundRect(pill.x - pill.w * 0.5, pill.y - pill.h * 0.5, pill.w, pill.h, 5);
            ctx.fill();
            ctx.strokeStyle = isCarve ? '#fde08d' : '#9ee5ff';
            ctx.lineWidth = 1.1;
            ctx.stroke();
            ctx.font = '800 8.5px "Segoe UI", system-ui, sans-serif';
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, pill.x, pill.y + 0.5);
          }
        }
      }
    }

    ctx.restore();
  }

  /** Find the clearest non-overlapping pill position around (cx, cy) avoiding stones, avoidPts, and sibling pills. */
  placeNonOverlappingPill(view, cx, cy, rad, w, h, stones, placedPills, avoidPts = []) {
    const pad = rad + h * 0.5 + 8;
    const candidates = [
      { x: cx, y: cy - pad },
      { x: cx, y: cy + pad },
      { x: cx - (rad + w * 0.5 + 8), y: cy },
      { x: cx + (rad + w * 0.5 + 8), y: cy },
      { x: cx - rad * 0.9, y: cy - pad * 0.95 },
      { x: cx + rad * 0.9, y: cy - pad * 0.95 },
      { x: cx - rad * 0.9, y: cy + pad * 0.95 },
      { x: cx + rad * 0.9, y: cy + pad * 0.95 },
    ];

    const p = view.panel;
    const stoneRad = SHEET.STONE_R * view.scale;
    const stonePx = stones.filter((s) => s.active).map((s) => this.worldToPx(view, s.x, s.y));

    let best = candidates[0];
    let bestScore = Infinity;

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      let score = i * 2;

      // Stay well inside ice panel bounds
      const minX = Math.max(p.x + 12, view.iceLeft + 6) + w * 0.5;
      const maxX = Math.min(p.x + p.w - 12, view.iceRight - 6) - w * 0.5;
      const minY = Math.max(p.y + 12, view.iceTop + 6) + h * 0.5;
      const maxY = Math.min(p.y + p.h - 12, view.iceBottom - 6) - h * 0.5;
      if (c.x < minX || c.x > maxX || c.y < minY || c.y > maxY) score += 2000;

      // Avoid every stone
      for (const sp of stonePx) {
        const dx = Math.max(0, Math.abs(c.x - sp.x) - w * 0.5);
        const dy = Math.max(0, Math.abs(c.y - sp.y) - h * 0.5);
        const d = Math.hypot(dx, dy);
        if (d < stoneRad + 7) score += 1200 + (stoneRad + 7 - d) * 30;
      }

      // Avoid other target ghost circles
      for (const ap of avoidPts) {
        const dx = Math.max(0, Math.abs(c.x - ap.x) - w * 0.5);
        const dy = Math.max(0, Math.abs(c.y - ap.y) - h * 0.5);
        const d = Math.hypot(dx, dy);
        if (d < rad + 6) score += 600;
      }

      // Avoid previously placed pills
      for (const pp of placedPills) {
        if (Math.abs(c.x - pp.x) < (w + pp.w) * 0.5 + 6 && Math.abs(c.y - pp.y) < (h + pp.h) * 0.5 + 6) {
          score += 1500;
        }
      }

      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    }

    return { x: best.x, y: best.y, w, h };
  }

  drawSkipBroomReticle(ctx, x, y, turn, z, animTime) {
    const pulse = 1 + Math.sin(animTime * 4.8) * 0.06;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(0.95 * Math.sqrt(z) * pulse, 0.95 * Math.sqrt(z) * pulse);

    // Soft target focus halo
    ctx.strokeStyle = 'rgba(20, 66, 112, 0.34)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();

    // Broom head cast shadow
    ctx.fillStyle = 'rgba(18, 32, 48, 0.28)';
    ctx.beginPath();
    ctx.roundRect(-3.5, -13, 9, 28, 3.5);
    ctx.fill();

    // Broom pad resting firmly on ice
    ctx.fillStyle = '#1b2733';
    ctx.beginPath();
    ctx.roundRect(-4.5, -15, 9, 30, 3.5);
    ctx.fill();
    ctx.strokeStyle = '#f4cf72';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Carbon-brass angled shaft extending up-right
    ctx.strokeStyle = '#314252';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(19, -24);
    ctx.stroke();

    ctx.strokeStyle = '#e3b856';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(19, -24);
    ctx.stroke();

    // Curved spin curl chevron beside broom reticle
    ctx.strokeStyle = '#12406a';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    if (turn >= 0) {
      ctx.arc(0, 0, 21, -0.55, 0.90, false);
    } else {
      ctx.arc(0, 0, 21, 0.55, -0.90, true);
    }
    ctx.stroke();
    ctx.restore();
  }

  // =========================================================================
  // 5. GRANITE STONES, EXPRESSIVE TOP-DOWN SWEEPERS & ZERO-OVERLAP CALIPERS
  // =========================================================================

  drawStonesAndSweepers(ctx, view, state, house) {
    const stones = state.stones || [];
    const countingSet = new Set(house.countingIds);
    const fgzActive = (state.match?.shotsPlayedInEnd ?? 0) < (state.match?.fgzStones ?? 4);

    // 1. Gleaming brass caliper measurement rings (drawn under stones, badges drawn after stones!)
    const showCalipers =
      house.measurements.length > 0 &&
      (this.camT > 0.35 || state.phase === 'END_SUMMARY' || state.phase === 'MATCH_OVER' || state.showCalipers);
    if (showCalipers) {
      this.drawCaliperArcsOnly(ctx, view, house);
    }

    // 2. Preview stone poised cleanly in the hack during AIM phase
    if (state.phase === 'AIM') {
      const hackPt = this.worldToPx(view, SHEET.RELEASE_X, 0);
      if (hackPt.x > view.panel.x - 40) {
        const turnTeam = state.match?.currentTurn || 'red';
        this.drawSingleStone(
          ctx,
          hackPt.x,
          hackPt.y,
          SHEET.STONE_R * view.scale,
          turnTeam,
          state.aim?.aimAngle ?? 0,
          false,
          0,
          false,
          view.zoom,
          null,
        );
        // Animated spin handle chevron around ready stone
        ctx.save();
        ctx.strokeStyle = TEAMS[turnTeam].primary;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        const sr = SHEET.STONE_R * view.scale + 6;
        if ((state.aim?.turn ?? 1) >= 0) {
          ctx.arc(hackPt.x, hackPt.y, sr, -0.72, 1.02, false);
        } else {
          ctx.arc(hackPt.x, hackPt.y, sr, 0.72, -1.02, true);
        }
        ctx.stroke();
        ctx.restore();
      }
    }

    // Precompute screen coordinates of active stones for zero-overlap badge placement
    const activeStones = stones.filter((s) => s.active);
    const stoneScreenPos = activeStones.map((s) => ({
      id: s.id,
      ...this.worldToPx(view, s.x, s.y),
    }));

    // 3. Draw every active granite stone
    for (const s of activeStones) {
      const pt = this.worldToPx(view, s.x, s.y);
      const rad = SHEET.STONE_R * view.scale;
      const isCounting = countingSet.has(s.id);
      const countRank = isCounting ? house.countingIds.indexOf(s.id) + 1 : 0;
      const isProtectedGuard = fgzActive && isInFreeGuardZone(s);

      this.drawSingleStone(
        ctx,
        pt.x,
        pt.y,
        rad,
        s.team,
        s.angle,
        isCounting,
        countRank,
        isProtectedGuard,
        view.zoom,
        stoneScreenPos,
        s.id,
      );
    }

    // 4. Expressive Top-Down Illustrated Sweepers gliding alongside moving stone
    if (
      state.phase === 'DELIVER' &&
      state.activeStone &&
      state.activeStone.active &&
      state.activeStone.moving &&
      !state.activeStone.hitAny
    ) {
      this.drawSweepers(
        ctx,
        view,
        state.activeStone,
        state.sweepIntensity || 0,
        state.sweepMode || 'carry',
        state.animTime || 0,
      );
    }

    // 5. Zero-overlap brass caliper cm badges rendered cleanly above stones
    if (showCalipers) {
      this.drawCaliperBadges(ctx, view, house, activeStones);
    }
  }

  drawSingleStone(
    ctx,
    px,
    py,
    rad,
    team,
    angle,
    isCounting,
    countRank,
    isProtectedGuard,
    zoom = 1,
    allStonePx = null,
    selfId = -1,
  ) {
    ctx.save();

    // Soft grounded running-band contact shadow
    ctx.fillStyle = 'rgba(18, 38, 62, 0.34)';
    ctx.beginPath();
    ctx.ellipse(px + 2.4 * Math.sqrt(zoom), py + 3.6 * Math.sqrt(zoom), rad * 1.04, rad * 0.98, 0, 0, Math.PI * 2);
    ctx.fill();

    // Crisp luminous counting stone ring
    if (isCounting) {
      ctx.beginPath();
      ctx.arc(px, py, rad + 3.8 * Math.sqrt(zoom), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 4.2 * Math.sqrt(zoom);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(px, py, rad + 3.8 * Math.sqrt(zoom), 0, Math.PI * 2);
      ctx.strokeStyle = team === 'red' ? '#ff4952' : '#ffcb38';
      ctx.lineWidth = 2.6 * Math.sqrt(zoom);
      ctx.stroke();
    }

    // Emerald-mint FGZ shield ring around protected guards
    if (isProtectedGuard) {
      ctx.beginPath();
      ctx.arc(px, py, rad + 4.2 * Math.sqrt(zoom), 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(22, 158, 118, 0.92)';
      ctx.lineWidth = 2.2 * Math.sqrt(zoom);
      ctx.setLineDash([5, 3.5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Ultra-crisp 160x160 pre-baked Ailsa Craig granite sprite (r=70 inside 160 => exact factor 160/70 = 2.2857)
    const sprite = team === 'red' ? this.textures.stoneRed : this.textures.stoneYellow;
    ctx.translate(px, py);
    ctx.rotate(angle);
    const drawSize = rad * (160 / 70);
    ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
    ctx.restore();

    // Counting rank badge (+1, +2, ...) smartly nudged away from any touching neighbor stone
    if (isCounting && countRank > 0) {
      const br = 8.4 * Math.sqrt(zoom);
      const angles = [-Math.PI * 0.25, -Math.PI * 0.75, Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.5, Math.PI * 0.5];
      let bestAng = angles[0];
      if (allStonePx) {
        let bestClear = -Infinity;
        for (const a of angles) {
          const cx = px + Math.cos(a) * (rad + br * 0.35);
          const cy = py + Math.sin(a) * (rad + br * 0.35);
          let minD = Infinity;
          for (const other of allStonePx) {
            if (other.id === selfId) continue;
            minD = Math.min(minD, Math.hypot(cx - other.x, cy - other.y));
          }
          if (minD > bestClear) {
            bestClear = minD;
            bestAng = a;
          }
        }
      }

      const bx = px + Math.cos(bestAng) * (rad + br * 0.28);
      const by = py + Math.sin(bestAng) * (rad + br * 0.28);
      ctx.save();
      ctx.fillStyle = team === 'red' ? '#b81a22' : '#c68804';
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.7;
      ctx.stroke();
      ctx.font = `800 ${Math.round(9.2 * Math.sqrt(zoom))}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${countRank}`, bx, by + 0.5);
      ctx.restore();
    }
  }

  /**
   * Expressive top-down illustrated curling sweepers:
   * - Athletic curlers with knit beanies + pom-poms, team parka shoulders with collar & yoke stripe,
   *   two angled arms gripping a carbon-fiber broom shaft, subtle sliding boots, and vibrant scrubbing broom head
   * - Carry Line: symmetric front-center scrub with cyan-white frost glow & crystal dust
   * - Carve Curl: lead sweeper leans aggressively onto curl edge with warm amber-gold shave glow
   */
  drawSweepers(ctx, view, stone, sweepIntensity, sweepMode, animTime) {
    const speed = Math.hypot(stone.vx, stone.vy);
    if (speed < 0.08) return;

    const dirX = stone.vx / speed;
    const dirY = stone.vy / speed;
    const perpX = -dirY;
    const perpY = dirX;
    const moveAng = Math.atan2(dirY, dirX);
    const teamInfo = TEAMS[stone.team] ?? TEAMS.red;
    const active = sweepIntensity > 0.05;
    const isCarve = sweepMode === 'carve';
    const curlSide = (stone.omega || 1) >= 0 ? 1 : -1;
    const s = (view.scale / 66.3) * 1.06;

    // Rapid scrubbing oscillation right ahead of the stone's running band
    const scrubFreq = 26 + sweepIntensity * 14;
    const scrubWave = active ? Math.sin(animTime * scrubFreq) : 0;
    const broomCenterX = stone.x + dirX * 0.45 + perpX * (isCarve ? curlSide * 0.14 : 0);
    const broomCenterY = stone.y + dirY * 0.45 + perpY * (isCarve ? curlSide * 0.14 : 0);

    // Glowing frost/shave scrubbing aura right ahead of the stone when actively sweeping
    if (active) {
      const auraPt = this.worldToPx(view, broomCenterX, broomCenterY);
      const auraR = (20 + sweepIntensity * 10) * s;
      const ag = ctx.createRadialGradient(auraPt.x, auraPt.y, 2, auraPt.x, auraPt.y, auraR);
      if (isCarve) {
        ag.addColorStop(0, 'rgba(255, 226, 132, 0.72)');
        ag.addColorStop(0.5, 'rgba(246, 168, 34, 0.30)');
        ag.addColorStop(1, 'rgba(246, 168, 34, 0)');
      } else {
        ag.addColorStop(0, 'rgba(235, 252, 255, 0.80)');
        ag.addColorStop(0.45, 'rgba(84, 214, 255, 0.36)');
        ag.addColorStop(1, 'rgba(84, 214, 255, 0)');
      }
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.arc(auraPt.x, auraPt.y, auraR, 0, Math.PI * 2);
      ctx.fill();
    }

    const sides = [-1, 1];
    for (const side of sides) {
      const isCarveLead = isCarve && side === curlSide;
      const isSweepingThis = active && (!isCarve || isCarveLead || sweepIntensity > 0.75);
      const leadOffset = isCarve ? (isCarveLead ? 0.40 : 0.08) : (side === -1 ? 0.34 : 0.14);
      const latOffset = side * (isSweepingThis ? (isCarveLead ? 0.56 : 0.64) : 0.80);

      const wx = stone.x + dirX * leadOffset + perpX * latOffset;
      const wy = stone.y + dirY * leadOffset + perpY * latOffset;
      const sp = this.worldToPx(view, wx, wy);

      // Compute scrubbing broom head world target
      const padScrub = isSweepingThis ? scrubWave * 0.24 * (side === -1 ? 1 : -0.85) : 0;
      const padWx = isSweepingThis
        ? broomCenterX + perpX * (padScrub + side * (isCarve ? 0.04 : 0.06))
        : wx + dirX * 0.26 - perpX * side * 0.18;
      const padWy = isSweepingThis
        ? broomCenterY + perpY * (padScrub + side * (isCarve ? 0.04 : 0.06))
        : wy + dirY * 0.26 - perpY * side * 0.18;
      const padPx = this.worldToPx(view, padWx, padWy);

      // Sweeper body faces slightly angled inward toward the broom head
      const bodyAng = moveAng - side * (isSweepingThis ? 0.46 : 0.24);
      const cosB = Math.cos(bodyAng);
      const sinB = Math.sin(bodyAng);
      const stride = Math.sin(animTime * 9.5 + (side > 0 ? 1.8 : 0)) * 3.0 * s;

      // Hand grip points along the carbon-fiber shaft
      const shoulderL = {
        x: sp.x + (-sinB) * (-8.2 * s),
        y: sp.y + cosB * (-8.2 * s),
      };
      const shoulderR = {
        x: sp.x + (-sinB) * (8.2 * s),
        y: sp.y + cosB * (8.2 * s),
      };
      const shaftVecX = padPx.x - sp.x;
      const shaftVecY = padPx.y - sp.y;
      const handUpper = { x: sp.x + shaftVecX * 0.34, y: sp.y + shaftVecY * 0.34 };
      const handLower = { x: sp.x + shaftVecX * 0.62, y: sp.y + shaftVecY * 0.62 };

      ctx.save();

      // 1. Subtle sliding boots peeking from behind/under parka
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(moveAng);
      // Grounded cast shadow of entire curler
      ctx.fillStyle = 'rgba(16, 34, 52, 0.24)';
      ctx.beginPath();
      ctx.ellipse(2 * s, 3.2 * s, 11.5 * s, 12.2 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rear push boot & front gliding slider boot
      ctx.fillStyle = '#202b36';
      ctx.beginPath();
      ctx.ellipse(-6.5 * s + stride * 0.5, -4.2 * s, 5.2 * s, 2.7 * s, 0.1, 0, Math.PI * 2);
      ctx.ellipse(3.5 * s - stride * 0.4, 4.4 * s, 5.4 * s, 2.7 * s, -0.08, 0, Math.PI * 2);
      ctx.fill();
      // White curling slider sole edge
      ctx.strokeStyle = 'rgba(232, 244, 252, 0.72)';
      ctx.lineWidth = 1.0;
      ctx.stroke();
      ctx.restore();

      // 2. Scrubbing curling broom head pad on ice
      ctx.save();
      ctx.translate(padPx.x, padPx.y);
      ctx.rotate(moveAng + Math.PI * 0.5 + (isCarveLead ? curlSide * 0.22 : 0));
      ctx.fillStyle = 'rgba(14, 28, 42, 0.28)';
      ctx.beginPath();
      ctx.roundRect(-8.5 * s + 1, -3.2 * s + 1.5, 17 * s, 6.4 * s, 2.5 * s);
      ctx.fill();

      ctx.fillStyle = isSweepingThis ? (isCarve ? '#ebb014' : teamInfo.primary) : '#384856';
      ctx.beginPath();
      ctx.roundRect(-8.5 * s, -3.2 * s, 17 * s, 6.4 * s, 2.5 * s);
      ctx.fill();
      // Synthetic bristle edge & bright top trim
      ctx.fillStyle = isSweepingThis ? (isCarve ? '#fff1b0' : '#dcf7ff') : '#cbd5df';
      ctx.fillRect(-7 * s, -1.2 * s, 14 * s, 2.2 * s);
      ctx.strokeStyle = '#1d2730';
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.restore();

      // 3. Sleek carbon-fiber broom shaft from upper grip to scrubbing pad
      const buttX = sp.x - shaftVecX * 0.14;
      const buttY = sp.y - shaftVecY * 0.14;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#1f2b35';
      ctx.lineWidth = 3.2 * s;
      ctx.beginPath();
      ctx.moveTo(buttX, buttY);
      ctx.lineTo(padPx.x, padPx.y);
      ctx.stroke();

      // Metallic specular sheen + team accent band on shaft
      ctx.strokeStyle = isSweepingThis && isCarve ? '#f6be48' : '#7ea8c4';
      ctx.lineWidth = 1.1 * s;
      ctx.beginPath();
      ctx.moveTo(handUpper.x, handUpper.y);
      ctx.lineTo(padPx.x, padPx.y);
      ctx.stroke();

      // 4. Two angled parka sleeves extending forward + dark winter grip gloves
      const drawArm = (sh, hand) => {
        const elbowX = (sh.x + hand.x) * 0.5 + (-sinB) * (side * 2.5 * s);
        const elbowY = (sh.y + hand.y) * 0.5 + cosB * (side * 2.5 * s);
        ctx.strokeStyle = teamInfo.dark;
        ctx.lineWidth = 5.4 * s;
        ctx.beginPath();
        ctx.moveTo(sh.x, sh.y);
        ctx.quadraticCurveTo(elbowX, elbowY, hand.x, hand.y);
        ctx.stroke();

        ctx.strokeStyle = teamInfo.primary;
        ctx.lineWidth = 3.6 * s;
        ctx.beginPath();
        ctx.moveTo(sh.x, sh.y);
        ctx.quadraticCurveTo(elbowX, elbowY, hand.x, hand.y);
        ctx.stroke();

        // Insulated dark curling glove gripping shaft
        ctx.fillStyle = '#1d2630';
        ctx.beginPath();
        ctx.arc(hand.x, hand.y, 2.7 * s, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#9db4c6';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      };
      drawArm(shoulderL, side < 0 ? handLower : handUpper);
      drawArm(shoulderR, side < 0 ? handUpper : handLower);

      // 5. Team Parka Torso (athletic shoulders, yoke stripe & cozy collar fold)
      ctx.save();
      ctx.translate(sp.x, sp.y);
      ctx.rotate(bodyAng);

      // Parka shoulder silhouette
      ctx.fillStyle = teamInfo.primary;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.2 * s, 11.4 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = teamInfo.dark;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Athletic cream chest/shoulder stripe
      ctx.strokeStyle = 'rgba(255, 248, 232, 0.82)';
      ctx.lineWidth = 2.0 * s;
      ctx.beginPath();
      ctx.moveTo(1.2 * s, -9.2 * s);
      ctx.lineTo(1.2 * s, 9.2 * s);
      ctx.stroke();

      // Dark parka hood/collar tucked behind head
      ctx.fillStyle = teamInfo.dark;
      ctx.beginPath();
      ctx.ellipse(-2.8 * s, 0, 4.2 * s, 6.2 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      // 6. Illustrated Head + Knit Wool Beanie with Ribbed Cuff & Pom-Pom!
      ctx.fillStyle = '#f5e1c8';
      ctx.beginPath();
      ctx.arc(2.6 * s, 0, 4.6 * s, 0, Math.PI * 2);
      ctx.fill();

      // Knit beanie crown
      ctx.fillStyle = stone.team === 'red' ? '#b81d25' : '#cf9208';
      ctx.beginPath();
      ctx.arc(1.2 * s, 0, 5.2 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#252f3a';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Cream ribbed knit beanie cuff band
      ctx.strokeStyle = '#fff5df';
      ctx.lineWidth = 1.6 * s;
      ctx.beginPath();
      ctx.arc(1.2 * s, 0, 4.5 * s, -1.05, 1.05);
      ctx.stroke();

      // Cute fuzzy beanie pom-pom
      ctx.fillStyle = '#fff8ea';
      ctx.beginPath();
      ctx.arc(-2.4 * s, 0, 2.2 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40, 48, 56, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.restore();
      ctx.restore();
    }
  }

  /** Draw gleaming brass caliper measurement arcs centered on the button pin. */
  drawCaliperArcsOnly(ctx, view, house) {
    const tee = this.worldToPx(view, SHEET.TEE_X, SHEET.TEE_Y);
    const showCount = Math.min(house.measurements.length, 4);
    ctx.save();

    for (let i = 0; i < showCount; i++) {
      const m = house.measurements[i];
      const isCounting = house.countingIds.includes(m.id);
      const isCutoff = house.firstOppDist !== null && Math.abs(m.dist - house.firstOppDist) < 1e-4;
      if (!isCounting && !isCutoff) continue;

      const rPx = m.dist * view.scale;

      // Gleaming outer brass caliper glow for counting stones
      if (isCounting) {
        ctx.beginPath();
        ctx.arc(tee.x, tee.y, rPx, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(246, 212, 118, 0.36)';
        ctx.lineWidth = 4.2 * Math.sqrt(view.zoom);
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(tee.x, tee.y, rPx, 0, Math.PI * 2);
      ctx.strokeStyle = isCounting
        ? m.team === 'red'
          ? 'rgba(222, 48, 54, 0.78)'
          : 'rgba(218, 154, 12, 0.84)'
        : 'rgba(28, 52, 76, 0.56)';
      ctx.lineWidth = isCounting ? 1.8 * Math.sqrt(view.zoom) : 1.3;
      ctx.setLineDash(isCounting ? [6, 4] : [3, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  /** Place crisp zero-overlap brass caliper cm badges automatically nudged clear of every stone & sibling badge. */
  drawCaliperBadges(ctx, view, house, activeStones) {
    const tee = this.worldToPx(view, SHEET.TEE_X, SHEET.TEE_Y);
    const p = view.panel;
    const stoneRad = SHEET.STONE_R * view.scale;
    const stonePx = activeStones.map((s) => this.worldToPx(view, s.x, s.y));
    const placedBadges = [];
    const showCount = Math.min(house.measurements.length, 4);

    // Reserve minimap rectangle if visible so badges never collide with it
    const mmRect = this.camT > 0.25 ? this.minimapView.rect : null;

    ctx.save();
    for (let i = 0; i < showCount; i++) {
      const m = house.measurements[i];
      const isCounting = house.countingIds.includes(m.id);
      const isCutoff = house.firstOppDist !== null && Math.abs(m.dist - house.firstOppDist) < 1e-4;
      if (!isCounting && !isCutoff) continue;

      const pt = this.worldToPx(view, m.x, m.y);
      const rPx = m.dist * view.scale;
      const baseAng = Math.atan2(pt.y - tee.y, pt.x - tee.x);
      const badgeW = 46;
      const badgeH = 17;

      // Test 16 candidate angles + 2 radial offsets to guarantee ZERO collision with stones or badges
      const angleOffsets = [
        0.52, -0.52, 0.92, -0.92, 1.32, -1.32, 1.78, -1.78,
        2.25, -2.25, 2.75, -2.75, 0.24, -0.24, Math.PI, 0,
      ];
      const radii = [Math.max(rPx + 15, 34), Math.max(rPx + 32, 52), Math.max(rPx - 16, 26)];

      let best = { lx: tee.x + Math.cos(baseAng + 0.6) * Math.max(rPx + 16, 36), ly: tee.y + Math.sin(baseAng + 0.6) * Math.max(rPx + 16, 36), ang: baseAng + 0.6 };
      let bestCost = Infinity;

      for (let ri = 0; ri < radii.length; ri++) {
        const radTry = radii[ri];
        for (let ai = 0; ai < angleOffsets.length; ai++) {
          const ang = baseAng + angleOffsets[ai];
          const lx = tee.x + Math.cos(ang) * radTry;
          const ly = tee.y + Math.sin(ang) * radTry;

          let cost = ai * 3.5 + ri * 18;

          // Keep strictly inside visible panel with clean padding
          if (lx - badgeW * 0.5 < p.x + 16 || lx + badgeW * 0.5 > p.x + p.w - 16 ||
              ly - badgeH * 0.5 < p.y + 14 || ly + badgeH * 0.5 > p.y + p.h - 14) {
            cost += 5000;
          }

          // Keep away from minimap
          if (mmRect &&
              lx + badgeW * 0.5 > mmRect.x - 8 && lx - badgeW * 0.5 < mmRect.x + mmRect.w + 8 &&
              ly + badgeH * 0.5 > mmRect.y - 8 && ly - badgeH * 0.5 < mmRect.y + mmRect.h + 8) {
            cost += 4000;
          }

          // Keep away from button pin
          if (Math.hypot(lx - tee.x, ly - tee.y) < 24) {
            cost += 1200;
          }

          // Strong zero-overlap penalty against EVERY active stone!
          for (const sp of stonePx) {
            const dx = Math.max(0, Math.abs(lx - sp.x) - badgeW * 0.5);
            const dy = Math.max(0, Math.abs(ly - sp.y) - badgeH * 0.5);
            const d = Math.hypot(dx, dy);
            if (d < stoneRad + 9) {
              cost += 3000 + (stoneRad + 9 - d) * 80;
            }
          }

          // Strong zero-overlap penalty against every already-placed badge!
          for (const pb of placedBadges) {
            if (Math.abs(lx - pb.x) < badgeW + 7 && Math.abs(ly - pb.y) < badgeH + 6) {
              cost += 3500;
            }
          }

          if (cost < bestCost) {
            bestCost = cost;
            best = { lx, ly, ang };
          }
        }
      }

      placedBadges.push({ x: best.lx, y: best.ly });

      // Crisp hairline brass leader tick back to caliper arc
      const arcX = tee.x + Math.cos(best.ang) * rPx;
      const arcY = tee.y + Math.sin(best.ang) * rPx;
      ctx.strokeStyle = isCounting ? 'rgba(244, 210, 114, 0.85)' : 'rgba(180, 206, 228, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(arcX, arcY);
      ctx.lineTo(best.lx, best.ly);
      ctx.stroke();

      ctx.fillStyle = isCounting ? '#f5cf72' : '#bdd4e6';
      ctx.beginPath();
      ctx.arc(arcX, arcY, 2.3, 0, Math.PI * 2);
      ctx.fill();

      // Gleaming brass-rimmed cm badge pill
      ctx.fillStyle = 'rgba(15, 25, 36, 0.92)';
      ctx.beginPath();
      ctx.roundRect(best.lx - badgeW * 0.5, best.ly - badgeH * 0.5, badgeW, badgeH, 5);
      ctx.fill();
      ctx.strokeStyle = isCounting ? '#edc462' : 'rgba(168, 198, 222, 0.62)';
      ctx.lineWidth = 1.25;
      ctx.stroke();

      ctx.font = '800 9.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isCounting ? '#ffe9a8' : '#d6e8f6';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${m.cm}cm`, best.lx, best.ly + 0.5);
    }
    ctx.restore();
  }

  // =========================================================================
  // 6. COLLISION SHOCKWAVES, SPARKS & RINK ATMOSPHERE LIGHTING
  // =========================================================================

  drawEffectsInView(ctx, view) {
    const z = Math.sqrt(view.zoom);
    ctx.save();
    for (const r of this.shockRings) {
      const p = this.worldToPx(view, r.x, r.y);
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r.radius * view.scale, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 226, 124, ${alpha * 0.94})`;
      ctx.lineWidth = (2.4 + r.strength * 3.2 * alpha) * z;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(p.x, p.y, r.radius * view.scale * 0.70, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.85})`;
      ctx.lineWidth = 1.8 * z;
      ctx.stroke();
    }

    for (const pt of this.particles) {
      const p = this.worldToPx(view, pt.x, pt.y);
      const alpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
      const sz = pt.size * z;

      ctx.fillStyle = pt.glow;
      ctx.globalAlpha = alpha * 0.68;
      ctx.beginPath();
      ctx.arc(p.x, p.y, sz * 1.55, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = pt.color;
      ctx.globalAlpha = alpha;
      if (pt.spark) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - sz * 1.2);
        ctx.lineTo(p.x + sz * 0.4, p.y);
        ctx.lineTo(p.x, p.y + sz * 1.2);
        ctx.lineTo(p.x - sz * 0.4, p.y);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, sz * 0.78, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** Venue-tailored skylight sunbeams, lake reflections, cabin warmth, or Grand Hall championship spotlights! */
  drawIceAtmosphereLighting(ctx, view, state, rink) {
    const theme = rink.theme || 'glasshouse';
    ctx.save();

    if (theme === 'glasshouse') {
      // Warm diagonal morning sunbeam shafts specifically illuminating the sunBands on the ice
      ctx.globalCompositeOperation = 'screen';
      const bands = rink.sunBands && rink.sunBands.length ? rink.sunBands : [{ x0: 4.5, x1: 7.4 }, { x0: 10.6, x1: 13.4 }];
      for (const band of bands) {
        const b0 = this.worldToPx(view, band.x0, -SHEET.HALF_WIDTH);
        const b1 = this.worldToPx(view, band.x1, SHEET.HALF_WIDTH);
        const skew = 86 * view.zoom;
        const g = ctx.createLinearGradient(b0.x, view.iceTop, b1.x + skew, view.iceBottom);
        g.addColorStop(0.0, 'rgba(255, 246, 208, 0.22)');
        g.addColorStop(0.45, 'rgba(255, 250, 228, 0.10)');
        g.addColorStop(1.0, 'rgba(255, 244, 200, 0.02)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.moveTo(b0.x - 10, view.iceTop);
        ctx.lineTo(b1.x, view.iceTop);
        ctx.lineTo(b1.x + skew, view.iceBottom);
        ctx.lineTo(b0.x - 10 + skew * 0.75, view.iceBottom);
        ctx.closePath();
        ctx.fill();
      }
    } else if (theme === 'boathouse') {
      // Soft golden pier-lantern glow hugging top & bottom ice sideboards
      const lanternXs = [1.4, 5.2, 9.2, 13.0, 16.5];
      ctx.globalCompositeOperation = 'screen';
      for (const wx of lanternXs) {
        const lx = view.originX + wx * view.scale;
        for (const ly of [view.iceTop, view.iceBottom]) {
          const g = ctx.createRadialGradient(lx, ly, 4, lx, ly, 76 * view.zoom);
          g.addColorStop(0, 'rgba(255, 214, 126, 0.18)');
          g.addColorStop(1, 'rgba(255, 194, 92, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(lx, ly, 76 * view.zoom, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (theme === 'lodge') {
      // Cozy amber hearth/lamp bounce along top & bottom snow-frosted boards + soft twilight cool edge
      const g = ctx.createLinearGradient(0, view.iceTop, 0, view.iceBottom);
      g.addColorStop(0.0, 'rgba(255, 196, 102, 0.15)');
      g.addColorStop(0.14, 'rgba(255, 210, 140, 0.02)');
      g.addColorStop(0.86, 'rgba(255, 210, 140, 0.02)');
      g.addColorStop(1.0, 'rgba(255, 186, 92, 0.14)');
      ctx.fillStyle = g;
      ctx.fillRect(view.iceLeft, view.iceTop, view.iceW, view.iceH);
    } else if (theme === 'grandhall') {
      // Dramatic championship bonspiel overhead spotlight pools illuminating the house & delivery lane!
      const tee = this.worldToPx(view, SHEET.TEE_X, SHEET.TEE_Y);
      const mid = this.worldToPx(view, 7.6, 0);

      // Subtle arena edge vignette so spotlights truly command the stage
      const vig = ctx.createRadialGradient(tee.x, tee.y, SHEET.R_12 * view.scale * 0.9, tee.x, tee.y, view.iceW * 0.95);
      vig.addColorStop(0, 'rgba(255, 255, 255, 0)');
      vig.addColorStop(0.55, 'rgba(18, 30, 44, 0.04)');
      vig.addColorStop(1, 'rgba(12, 22, 34, 0.16)');
      ctx.fillStyle = vig;
      ctx.fillRect(view.iceLeft, view.iceTop, view.iceW, view.iceH);

      ctx.globalCompositeOperation = 'screen';
      const housePool = ctx.createRadialGradient(tee.x, tee.y, 10, tee.x, tee.y, SHEET.R_12 * view.scale * 1.38);
      housePool.addColorStop(0, 'rgba(255, 252, 232, 0.24)');
      housePool.addColorStop(0.58, 'rgba(255, 248, 218, 0.09)');
      housePool.addColorStop(1, 'rgba(255, 246, 210, 0)');
      ctx.fillStyle = housePool;
      ctx.beginPath();
      ctx.arc(tee.x, tee.y, SHEET.R_12 * view.scale * 1.38, 0, Math.PI * 2);
      ctx.fill();

      const lanePool = ctx.createRadialGradient(mid.x, mid.y, 10, mid.x, mid.y, 190 * view.zoom);
      lanePool.addColorStop(0, 'rgba(255, 250, 232, 0.14)');
      lanePool.addColorStop(1, 'rgba(255, 250, 232, 0)');
      ctx.fillStyle = lanePool;
      ctx.beginPath();
      ctx.arc(mid.x, mid.y, 190 * view.zoom, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // =========================================================================
  // 7. CORNER FULL-SHEET MINIMAP (VISIBLE IN 1.64x HOUSE CLOSE-UP MODE)
  // =========================================================================

  drawMinimap(ctx, state, rink, house, alpha) {
    const mm = this.minimapView;
    const r = mm.rect;

    ctx.save();
    ctx.globalAlpha = alpha;

    // Grounded shadow & dark cedar-slate broadcast radar frame
    ctx.fillStyle = 'rgba(8, 14, 22, 0.45)';
    ctx.beginPath();
    ctx.roundRect(r.x + 2, r.y + 3, r.w, r.h, 8);
    ctx.fill();

    ctx.fillStyle = 'rgba(17, 26, 35, 0.94)';
    ctx.beginPath();
    ctx.roundRect(r.x, r.y, r.w, r.h, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 194, 112, 0.78)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Header micro-bar
    ctx.font = '800 8.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f2dca0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('FULL SHEET OVERVIEW', r.x + 9, r.y + 9.5);

    ctx.font = '700 8px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#9cc0da';
    ctx.textAlign = 'right';
    ctx.fillText('CLICK TO AIM', r.x + r.w - 9, r.y + 9.5);

    // Clipped miniature sheet
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(mm.iceLeft, mm.iceTop, mm.iceW, mm.iceH, 3);
    ctx.clip();

    ctx.fillStyle = '#e7f4fc';
    ctx.fillRect(mm.iceLeft, mm.iceTop, mm.iceW, mm.iceH);

    // Miniature house rings
    const tee = this.worldToPx(mm, SHEET.TEE_X, SHEET.TEE_Y);
    const mRings = [
      { rad: SHEET.R_12, col: rink.ringOuter || '#ce3038' },
      { rad: SHEET.R_8, col: '#f5fbff' },
      { rad: SHEET.R_4, col: rink.ringInner || '#1f5aa8' },
      { rad: SHEET.R_BUTTON, col: '#ffffff' },
    ];
    for (const rg of mRings) {
      ctx.beginPath();
      ctx.arc(tee.x, tee.y, rg.rad * mm.scale, 0, Math.PI * 2);
      ctx.fillStyle = rg.col;
      ctx.fill();
    }

    // Miniature regulation lines
    const vLine = (wx, col, lw = 1) => {
      const p0 = this.worldToPx(mm, wx, -SHEET.HALF_WIDTH);
      const p1 = this.worldToPx(mm, wx, SHEET.HALF_WIDTH);
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    };
    const cl0 = this.worldToPx(mm, SHEET.HACK_X, 0);
    const cl1 = this.worldToPx(mm, SHEET.BACK_LINE_X, 0);
    ctx.strokeStyle = 'rgba(26, 56, 84, 0.35)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(cl0.x, cl0.y);
    ctx.lineTo(cl1.x, cl1.y);
    ctx.stroke();
    vLine(SHEET.NEAR_HOG_X, 'rgba(186, 40, 48, 0.65)', 1.3);
    vLine(SHEET.FAR_HOG_X, 'rgba(186, 40, 48, 0.65)', 1.3);
    vLine(SHEET.TEE_X, 'rgba(26, 56, 84, 0.45)', 0.8);
    vLine(SHEET.BACK_LINE_X, 'rgba(26, 56, 84, 0.55)', 1.0);

    // Faint swept glaze lanes on minimap
    if (state.iceField && state.iceField.trails) {
      for (const trail of state.iceField.trails) {
        if (!trail.points || trail.points.length < 2) continue;
        ctx.beginPath();
        for (let i = 0; i < trail.points.length; i++) {
          const p = this.worldToPx(mm, trail.points[i].x, trail.points[i].y);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = 'rgba(56, 186, 246, 0.42)';
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    }

    // Miniature AIM trajectory curve
    if (state.phase === 'AIM' && state.aimPreview?.unswept?.points?.length > 1) {
      const pts = state.aimPreview.unswept.points;
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = this.worldToPx(mm, pts[i].x, pts[i].y);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = TEAMS[state.match?.currentTurn || 'red'].primary;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Active zoomed camera viewport frame highlight
    const v = this.activeView;
    const visX0 = (v.panel.x - v.originX) / v.scale;
    const visX1 = (v.panel.x + v.panel.w - v.originX) / v.scale;
    const visY0 = (v.panel.y - v.originY) / v.scale;
    const visY1 = (v.panel.y + v.panel.h - v.originY) / v.scale;
    const vp0 = this.worldToPx(mm, Math.max(SHEET.X_MIN, visX0), Math.max(-SHEET.HALF_WIDTH, visY0));
    const vp1 = this.worldToPx(mm, Math.min(SHEET.X_MAX, visX1), Math.min(SHEET.HALF_WIDTH, visY1));
    ctx.strokeStyle = 'rgba(242, 198, 86, 0.92)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(vp0.x, vp0.y, Math.max(4, vp1.x - vp0.x), Math.max(4, vp1.y - vp0.y));

    // All active stones rendered as crisp high-contrast beads
    for (const s of state.stones || []) {
      if (!s.active) continue;
      const sp = this.worldToPx(mm, s.x, s.y);
      const rad = Math.max(3.2, SHEET.STONE_R * mm.scale * 1.15);
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
      ctx.fillStyle = s.team === 'red' ? '#e12b34' : '#f2b81a';
      ctx.fill();
      ctx.strokeStyle = '#1b2630';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }

    ctx.restore();

    // Subtle inset border around miniature sheet
    ctx.strokeStyle = 'rgba(134, 174, 204, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(mm.iceLeft, mm.iceTop, mm.iceW, mm.iceH, 3);
    ctx.stroke();

    ctx.restore();
  }

  // =========================================================================
  // 8. ZERO-OVERLAP ON-ICE DECISION STORYTELLING CARDS
  // =========================================================================

  drawOnIceStoryCards(ctx, view, state, house) {
    this.drawTopLeftBannerCard(ctx, view, state);
    this.drawBottomLeftSweepOutcomeCard(ctx, view, state);
  }

  /** Compact dark-slate & brass callout card anchored cleanly at upper-left near the hack (never covering house!). */
  drawTopLeftBannerCard(ctx, view, state) {
    // Avoid overlapping the interactive Skip's Tactical Calls HTML overlay during AIM
    if (state.phase === 'AIM' && state.skipAdvice && state.skipAdvice.length > 0) {
      return;
    }

    let eyebrow = '';
    let headline = '';
    let accentTeam = state.match?.currentTurn || 'red';

    if (state.bannerCallout) {
      if (typeof state.bannerCallout === 'string') {
        eyebrow = state.skipCallHeader || 'TACTICAL CALL';
        headline = state.bannerCallout;
      } else {
        eyebrow = state.bannerCallout.badge || state.bannerCallout.eyebrow || state.bannerCallout.header || state.bannerCallout.top || '';
        headline = state.bannerCallout.title || state.bannerCallout.headline || state.bannerCallout.detail || state.bannerCallout.bottom || state.bannerCallout.subtitle || '';
        if (state.bannerCallout.team) accentTeam = state.bannerCallout.team;
      }
    } else if (state.phase === 'AIM' || state.phase === 'DELIVER' || state.phase === 'AI_THINK') {
      eyebrow = state.skipCallHeader || '';
      headline = state.skipCallDetail || '';
    } else {
      return;
    }

    if (!eyebrow && !headline) return;

    ctx.save();
    ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
    const w1 = ctx.measureText(eyebrow.toUpperCase()).width;
    ctx.font = '700 11.5px "Segoe UI", system-ui, sans-serif';
    const w2 = ctx.measureText(headline).width;

    const cardH = headline ? 42 : 28;
    const isHouseCam = this.camT > 0.35;
    const mm = this.minimapView.rect;
    const maxW = isHouseCam ? mm.w : 352;
    const cardW = Math.min(maxW, Math.max(198, Math.max(w1, w2) + 34));

    let bx = isHouseCam ? mm.x : view.iceLeft + 12;
    let by = isHouseCam ? mm.y + mm.h + 8 : view.iceTop + 10;

    // Safety check: if any active stone overlaps this box (e.g. a very high far-left guard in house zoom), shift right/bottom!
    const overlapsStone = (x, y, w, h) => {
      const sr = SHEET.STONE_R * view.scale + 10;
      for (const s of state.stones || []) {
        if (!s.active) continue;
        const sp = this.worldToPx(view, s.x, s.y);
        if (sp.x > x - sr && sp.x < x + w + sr && sp.y > y - sr && sp.y < y + h + sr) return true;
      }
      return false;
    };
    if (overlapsStone(bx, by, cardW, cardH)) {
      const altY = view.panel.y + 16;
      const altX = view.panel.x + view.panel.w - cardW - 16;
      if (!overlapsStone(altX, altY, cardW, cardH)) {
        bx = altX;
        by = altY;
      }
    }

    // Crisp dark-slate frosted card with brass outline & team bar
    ctx.fillStyle = 'rgba(13, 21, 30, 0.88)';
    ctx.beginPath();
    ctx.roundRect(bx, by, cardW, cardH, 7);
    ctx.fill();
    ctx.strokeStyle = 'rgba(228, 190, 106, 0.68)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Vertical team accent bar
    ctx.fillStyle = TEAMS[accentTeam]?.primary || '#d82b34';
    ctx.beginPath();
    ctx.roundRect(bx + 7, by + 7, 4, cardH - 14, 2);
    ctx.fill();

    // Clip text neatly inside card width
    ctx.save();
    ctx.beginPath();
    ctx.rect(bx + 16, by, cardW - 22, cardH);
    ctx.clip();

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    if (headline) {
      ctx.font = '800 9.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#f4d98e';
      ctx.fillText(eyebrow.toUpperCase(), bx + 17, by + 13.5);

      ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#eef6fd';
      ctx.fillText(headline, bx + 17, by + 29.5);
    } else {
      ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#f4d98e';
      ctx.fillText(eyebrow.toUpperCase(), bx + 17, by + cardH * 0.5 + 0.5);
    }

    ctx.restore();
    ctx.restore();
  }

  /**
   * Bottom-Left Broadcast Live Sweep Outcome Card (during DELIVER when sweeping):
   * Shows exact real-physics outcome swing ("NO SWEEP: YEL +1 → SWEEP NOW: RED +1")
   * and carry/line telemetry ("+2.0m CARRY · 18cm LINE"), anchored safely clear of the house!
   */
  drawBottomLeftSweepOutcomeCard(ctx, view, state) {
    if (state.phase !== 'DELIVER' || !state.liveFinish || (state.sweepIntensity || 0) <= 0.05) return;
    if (state.activeStone && state.activeStone.hitAny) return;

    const { coast, active, carryDeltaM, lateralDeltaCm } = state.liveFinish;
    if (!coast || !active) return;

    const isCarve = state.sweepMode === 'carve';
    const formatOutcome = (proj) => {
      if (proj.scoringTeam && proj.scorePoints > 0) {
        return {
          text: `${TEAMS[proj.scoringTeam].short} +${proj.scorePoints}`,
          color: proj.scoringTeam === 'red' ? '#ff7c82' : '#ffd866',
        };
      }
      return { text: 'BLANK 0', color: '#b4c9db' };
    };

    const coastOut = formatOutcome(coast);
    const activeOut = formatOutcome(active);
    const signCarry = carryDeltaM >= 0 ? '+' : '';
    const line2 = isCarve
      ? `CARVE CURL · ${signCarry}${carryDeltaM.toFixed(1)}m CARRY · ${Math.abs(lateralDeltaCm)}cm HOOK`
      : `${signCarry}${carryDeltaM.toFixed(1)}m CARRY · ${Math.abs(lateralDeltaCm)}cm LINE`;

    const cardW = 336;
    const cardH = 48;
    const bx = this.camT > 0.35 ? view.panel.x + 16 : view.iceLeft + 12;
    const by = this.camT > 0.35 ? view.panel.y + view.panel.h - cardH - 12 : view.iceBottom - cardH - 10;

    ctx.save();
    // Broadcast glass background
    ctx.fillStyle = 'rgba(11, 21, 32, 0.92)';
    ctx.beginPath();
    ctx.roundRect(bx, by, cardW, cardH, 8);
    ctx.fill();

    // Glowing cyan (Carry) or warm amber-gold (Carve) accent frame
    const accent = isCarve ? '#f59e0b' : '#22b8f5';
    ctx.strokeStyle = isCarve ? 'rgba(245, 174, 34, 0.84)' : 'rgba(42, 192, 252, 0.84)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Left live sweep stripe
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.roundRect(bx + 6, by + 7, 4, cardH - 14, 2);
    ctx.fill();

    // Row 1: "NO SWEEP: <team> <pts>  →  SWEEP NOW: <team> <pts>"
    let cx = bx + 16;
    const row1Y = by + 16.5;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    ctx.font = '800 9.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#96b4cc';
    const s1 = 'NO SWEEP: ';
    ctx.fillText(s1, cx, row1Y);
    cx += ctx.measureText(s1).width;

    ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = coastOut.color;
    ctx.fillText(coastOut.text, cx, row1Y);
    cx += ctx.measureText(coastOut.text).width;

    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = accent;
    const arrow = '  →  ';
    ctx.fillText(arrow, cx, row1Y);
    cx += ctx.measureText(arrow).width;

    ctx.font = '800 9.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isCarve ? '#fde08d' : '#a8e6ff';
    const s2 = 'SWEEP NOW: ';
    ctx.fillText(s2, cx, row1Y);
    cx += ctx.measureText(s2).width;

    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = activeOut.color;
    ctx.fillText(activeOut.text, cx, row1Y);

    // Row 2: Exact carry & line delta readout + active mode badge
    const row2Y = by + 34.5;
    ctx.font = '800 10.5px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(line2, bx + 16, row2Y);

    // Mode pill + live pulsing dot on right
    const modeTag = isCarve ? 'CARVE' : 'CARRY';
    ctx.fillStyle = isCarve ? 'rgba(245, 158, 11, 0.24)' : 'rgba(34, 184, 245, 0.24)';
    ctx.beginPath();
    ctx.roundRect(bx + cardW - 56, by + 26, 46, 16, 4);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.font = '800 8px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = isCarve ? '#ffe6a3' : '#c6f0ff';
    ctx.textAlign = 'center';
    ctx.fillText(modeTag, bx + cardW - 33, by + 34.5);

    const pulse = 0.65 + 0.35 * Math.sin((state.animTime || 0) * 10);
    ctx.fillStyle = accent;
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.arc(bx + cardW - 14, by + 15.5, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}
