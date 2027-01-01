// Top-down curling hall renderer for Alderglen Pavilion:
// - Sunlit alpine skylight pavilion deck, snow-dusted spruce borders, warm timber rails & brass plaques
// - Luminous pebbled ice with painted house rings, FGZ shading, club medallion, and skylight beams
// - Persistent broom-glaze fast lanes + animated dual sweeping crew + sparkling frost mist
// - Curved aim trajectory preview (Unswept vs Swept), Skip's broom reticle, live line-bend comparison
// - Granite impact shock-rings, frost dust bursts, and synchronized 2.0x House Tactical Loupe with caliper arcs

import { SHEET, LAYOUT, TEAMS, PALETTE, ICE_CONDITIONS } from './config.js';
import { isInFreeGuardZone, evaluateHouse } from './rules.js';

export class RinkRenderer {
  constructor(canvas, textures) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.textures = textures;
    this.icePattern = this.ctx.createPattern(textures.icePebble, 'repeat');
    this.timberPattern = this.ctx.createPattern(textures.timberDeck, 'repeat');

    // Compute exact world-to-pixel transforms for both Main Full Sheet and 2.0x House Loupe
    this.mainView = this.buildMainSheetTransform();
    this.loupeView = this.buildHouseLoupeTransform();

    // Transient visual juice: frost spray, granite collision shock-rings, floating callouts
    this.particles = [];
    this.shockRings = [];
  }

  buildMainSheetTransform() {
    const p = LAYOUT.SHEET_PANEL;
    // Leave scenic sunlit timber walkways + spruce gallery strips above & below the ice sheet
    const padX = 24;
    const padY = 82;
    const availW = p.w - padX * 2;
    const availH = p.h - padY * 2;
    const worldW = SHEET.X_MAX - SHEET.X_MIN;
    const worldH = SHEET.HALF_WIDTH * 2;
    const scale = Math.min(availW / worldW, availH / worldH);

    const sheetPxW = worldW * scale;
    const sheetPxH = worldH * scale;
    const originX = p.x + (p.w - sheetPxW) * 0.5 - SHEET.X_MIN * scale;
    const originY = p.y + p.h * 0.5;

    return {
      panel: p,
      scale,
      originX,
      originY,
      iceLeft: p.x + (p.w - sheetPxW) * 0.5,
      iceTop: originY - SHEET.HALF_WIDTH * scale,
      iceW: sheetPxW,
      iceH: sheetPxH,
    };
  }

  buildHouseLoupeTransform() {
    const p = LAYOUT.LOUPE_PANEL;
    const headerH = 34;
    const pad = 12;
    const boxX = p.x + pad;
    const boxY = p.y + headerH + 6;
    const boxW = p.w - pad * 2;
    const boxH = p.h - headerH - pad - 6;

    // Frame X from guard-front (11.5 m) to backline+ (17.2 m) and full width (-2.95..+2.95)
    const minX = 11.45;
    const maxX = 17.25;
    const worldW = maxX - minX;
    const worldH = SHEET.HALF_WIDTH * 2;
    const scale = Math.min(boxW / worldW, boxH / worldH);

    const centerX = (minX + maxX) * 0.5;
    const originX = boxX + boxW * 0.5 - centerX * scale;
    const originY = boxY + boxH * 0.5;

    return {
      panel: p,
      boxX,
      boxY,
      boxW,
      boxH,
      scale,
      originX,
      originY,
    };
  }

  /** Convert world meters (x, y) to canvas pixels in a given view. */
  worldToPx(view, wx, wy) {
    return {
      x: view.originX + wx * view.scale,
      y: view.originY + wy * view.scale,
    };
  }

  /** Convert canvas pixel coordinates to world meters (supports clicking both Main Sheet and House Loupe!). */
  pxToWorld(px, py) {
    const lv = this.loupeView;
    if (px >= lv.boxX && px <= lv.boxX + lv.boxW && py >= lv.boxY && py <= lv.boxY + lv.boxH) {
      return {
        x: (px - lv.originX) / lv.scale,
        y: (py - lv.originY) / lv.scale,
        inLoupe: true,
      };
    }
    const mv = this.mainView;
    if (px >= mv.panel.x && px <= mv.panel.x + mv.panel.w && py >= mv.panel.y && py <= mv.panel.y + mv.panel.h) {
      return {
        x: (px - mv.originX) / mv.scale,
        y: (py - mv.originY) / mv.scale,
        inLoupe: false,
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
    for (let i = 0; i < count; i++) {
      const side = (Math.random() - 0.5) * 0.45;
      const spread = (Math.random() - 0.5) * 1.1;
      this.particles.push({
        x: wx + dirX * 0.36 + perpX * side,
        y: wy + dirY * 0.36 + perpY * side,
        vx: -dirX * (0.4 + Math.random() * 0.8) + perpX * spread,
        vy: -dirY * (0.4 + Math.random() * 0.8) + perpY * spread,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.55,
        size: 1.6 + Math.random() * 2.2,
        color: sweepMode === 'carve' ? '#ffe09b' : '#ffffff',
        glow: sweepMode === 'carve' ? 'rgba(245, 185, 65, 0.7)' : 'rgba(120, 218, 255, 0.85)',
      });
    }
    if (this.particles.length > 180) this.particles.splice(0, this.particles.length - 180);
  }

  spawnCollisionEffect(col) {
    const strength = Math.min(1, col.impulse / 4.5);
    this.shockRings.push({
      x: col.x,
      y: col.y,
      radius: 0.12,
      maxRadius: 0.65 + strength * 0.95,
      life: 0.42 + strength * 0.18,
      maxLife: 0.42 + strength * 0.18,
      strength,
    });

    const sparkCount = Math.round(10 + strength * 18);
    for (let i = 0; i < sparkCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * (2.6 + strength * 2.2);
      this.particles.push({
        x: col.x,
        y: col.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.32 + Math.random() * 0.28,
        maxLife: 0.55,
        size: 2.0 + Math.random() * 2.6,
        color: i % 3 === 0 ? '#ffe7a6' : '#ffffff',
        glow: i % 3 === 0 ? 'rgba(255, 194, 72, 0.85)' : 'rgba(170, 232, 255, 0.85)',
      });
    }
  }

  updateEffects(dt) {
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

  /** Render the complete 1280x720 Alderglen Pavilion frame. */
  render(state) {
    const ctx = this.ctx;
    ctx.save();

    // Warm alpine conservatory backdrop behind panels
    const bgGrad = ctx.createLinearGradient(0, 0, 0, LAYOUT.HEIGHT);
    bgGrad.addColorStop(0, '#2a3742');
    bgGrad.addColorStop(1, '#1b242c');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, LAYOUT.WIDTH, LAYOUT.HEIGHT);

    const house = evaluateHouse(state.stones);

    // 1. Main Sunlit Alpine Pavilion Full-Sheet View
    this.drawMainPavilionPanel(ctx, state, house);

    // 2. Synchronized 2.0x House Tactical Loupe Panel (Right Top)
    this.drawHouseLoupePanel(ctx, state, house);

    // 3. Tactical Skip Telemetry & Ice Glaze Card (Right Bottom)
    this.drawTelemetryPanel(ctx, state, house);

    ctx.restore();
  }

  drawMainPavilionPanel(ctx, state, house) {
    const mv = this.mainView;
    const p = mv.panel;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, p.h, 12);
    ctx.clip();

    // Honey-birch pavilion timber walkways surrounding the sheet
    ctx.fillStyle = this.timberPattern || '#c59965';
    ctx.fillRect(p.x, p.y, p.w, p.h);

    // Warm skylight ambient vignette over timber walkways
    const deckShade = ctx.createLinearGradient(p.x, p.y, p.x, p.y + p.h);
    deckShade.addColorStop(0, 'rgba(32, 24, 16, 0.34)');
    deckShade.addColorStop(0.16, 'rgba(255, 244, 214, 0.08)');
    deckShade.addColorStop(0.5, 'rgba(255, 248, 224, 0.02)');
    deckShade.addColorStop(0.84, 'rgba(255, 244, 214, 0.08)');
    deckShade.addColorStop(1, 'rgba(32, 24, 16, 0.38)');
    ctx.fillStyle = deckShade;
    ctx.fillRect(p.x, p.y, p.w, p.h);

    // Alpine glasshouse scenic borders: frosted window mullions, snow-dusted spruce boughs & cozy wooden spectator benches
    this.drawPavilionArchitecture(ctx, mv, state);

    // Raised varnished cedar rink bumper frame with brass corner brackets
    const bPad = 8;
    ctx.fillStyle = '#4f3320';
    ctx.beginPath();
    ctx.roundRect(mv.iceLeft - bPad, mv.iceTop - bPad, mv.iceW + bPad * 2, mv.iceH + bPad * 2, 8);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#d4a84f';
    ctx.stroke();

    // Brass corner brackets
    this.drawBrassCorner(ctx, mv.iceLeft - bPad, mv.iceTop - bPad, 1, 1);
    this.drawBrassCorner(ctx, mv.iceLeft + mv.iceW + bPad, mv.iceTop - bPad, -1, 1);
    this.drawBrassCorner(ctx, mv.iceLeft - bPad, mv.iceTop + mv.iceH + bPad, 1, -1);
    this.drawBrassCorner(ctx, mv.iceLeft + mv.iceW + bPad, mv.iceTop + mv.iceH + bPad, -1, -1);

    // Clip to exact ice sheet surface
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(mv.iceLeft, mv.iceTop, mv.iceW, mv.iceH, 4);
    ctx.clip();

    this.drawIceSurface(ctx, mv, state, false);
    this.drawGlazeTrails(ctx, mv, state.iceField, false);
    this.drawAimOrLivePaths(ctx, mv, state, false);
    this.drawStonesAndSweepers(ctx, mv, state, house, false);
    this.drawEffectsInView(ctx, mv);
    this.drawSkylightBeams(ctx, mv);

    ctx.restore();

    // Sheet brass plaque on top timber rail
    this.drawSheetPlaque(ctx, mv, state);

    // Panel outer border
    ctx.strokeStyle = 'rgba(222, 186, 114, 0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(p.x + 0.75, p.y + 0.75, p.w - 1.5, p.h - 1.5, 12);
    ctx.stroke();

    ctx.restore();
  }

  drawPavilionArchitecture(ctx, mv, state) {
    const p = mv.panel;
    const topSpace = mv.iceTop - p.y;
    const botY = mv.iceTop + mv.iceH + 10;

    // Top gallery: alpine snow-window sill + evergreen spruce clusters + wooden spectator bench
    ctx.fillStyle = '#e4eff7';
    ctx.fillRect(p.x, p.y, p.w, 16);
    ctx.fillStyle = 'rgba(130, 174, 206, 0.42)';
    ctx.fillRect(p.x, p.y + 13, p.w, 3);

    // Skylight timber roof rafters crossing the walkway edges
    ctx.fillStyle = 'rgba(72, 46, 26, 0.34)';
    for (let rx = p.x + 70; rx < p.x + p.w - 30; rx += 145) {
      ctx.fillRect(rx, p.y, 12, topSpace - 8);
      ctx.fillRect(rx, botY, 12, p.y + p.h - botY);
    }

    // Snow-dusted alpine spruce tufts tucked by the glasshouse corners
    const spruceSpots = [
      { x: p.x + 36, y: p.y + 24, s: 1.0 },
      { x: p.x + 62, y: p.y + 20, s: 0.78 },
      { x: p.x + p.w - 42, y: p.y + 24, s: 1.05 },
      { x: p.x + p.w - 72, y: p.y + 20, s: 0.8 },
      { x: p.x + 42, y: p.y + p.h - 24, s: 0.95 },
      { x: p.x + p.w - 44, y: p.y + p.h - 24, s: 1.0 },
    ];
    for (const sp of spruceSpots) {
      this.drawSpruceCluster(ctx, sp.x, sp.y, sp.s);
    }

    // Wooden club benches & seated winter spectators on top and bottom walkways
    const benchXs = [p.x + 150, p.x + 360, p.x + 585];
    for (let bi = 0; bi < benchXs.length; bi++) {
      const bx = benchXs[bi];
      // Top bench
      ctx.fillStyle = '#6f4828';
      ctx.beginPath();
      ctx.roundRect(bx, p.y + 30, 120, 14, 4);
      ctx.fill();
      ctx.strokeStyle = '#3c2412';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Bottom bench
      ctx.fillStyle = '#6f4828';
      ctx.beginPath();
      ctx.roundRect(bx + 24, p.y + p.h - 46, 120, 14, 4);
      ctx.fill();
      ctx.stroke();

      // Subtle overhead spectators (scarves & wool caps in muted alpine tones)
      const capColors = ['#a83c3c', '#2d5c88', '#c9932e', '#3c6e57', '#6c4f7a'];
      for (let k = 0; k < 3; k++) {
        const sx = bx + 22 + k * 36;
        const sy = p.y + 35;
        ctx.fillStyle = 'rgba(20, 16, 12, 0.25)';
        ctx.beginPath();
        ctx.arc(sx + 1, sy + 2, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = capColors[(bi * 3 + k) % capColors.length];
        ctx.beginPath();
        ctx.arc(sx, sy, 7.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f3e5cf';
        ctx.beginPath();
        ctx.arc(sx, sy + 1, 3.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Spare granite stone racks neatly parked on the left boardwalk near the hack
    this.drawSideStoneRack(ctx, mv.iceLeft + 26, p.y + 52, 'red', state.match.stonesLeft.red);
    this.drawSideStoneRack(ctx, mv.iceLeft + 26, p.y + p.h - 54, 'yellow', state.match.stonesLeft.yellow);

    // Distance yardage / curling zone plaques painted along bottom wooden rail
    ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(54, 32, 16, 0.78)';
    ctx.textAlign = 'center';
    const marks = [
      { x: SHEET.HACK_X, label: 'HACK' },
      { x: SHEET.NEAR_HOG_X, label: 'NEAR HOG' },
      { x: SHEET.FAR_HOG_X, label: 'FAR HOG' },
      { x: (SHEET.FAR_HOG_X + SHEET.TEE_X - SHEET.R_12) * 0.5, label: 'GUARD ZONE' },
      { x: SHEET.TEE_X, label: 'TEE / BUTTON' },
      { x: SHEET.BACK_LINE_X, label: 'BACK' },
    ];
    for (const m of marks) {
      const pt = this.worldToPx(mv, m.x, 0);
      ctx.fillText(m.label, pt.x, mv.iceTop + mv.iceH + 22);
    }
  }

  drawSpruceCluster(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    // Soft shadow
    ctx.fillStyle = 'rgba(20, 26, 22, 0.25)';
    ctx.beginPath();
    ctx.arc(2, 3, 18, 0, Math.PI * 2);
    ctx.fill();
    // Deep spruce needles
    const needles = 8;
    for (let i = 0; i < needles; i++) {
      const a = (i / needles) * Math.PI * 2;
      ctx.fillStyle = i % 2 === 0 ? '#2b5842' : '#3a6e54';
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * 9, Math.sin(a) * 9, 10, 5.2, a, 0, Math.PI * 2);
      ctx.fill();
    }
    // Snow dusting on pine crown
    ctx.fillStyle = 'rgba(240, 248, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(-2, -2, 6.2, 0, Math.PI * 2);
    ctx.arc(5, 1, 4.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawSideStoneRack(ctx, x, y, team, count) {
    const teamInfo = TEAMS[team];
    ctx.save();
    ctx.fillStyle = 'rgba(42, 27, 17, 0.72)';
    ctx.beginPath();
    ctx.roundRect(x - 10, y - 10, 124, 20, 6);
    ctx.fill();
    ctx.strokeStyle = 'rgba(218, 178, 96, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();

    for (let i = 0; i < 6; i++) {
      const cx = x + 4 + i * 19;
      ctx.beginPath();
      ctx.arc(cx, y, 6.5, 0, Math.PI * 2);
      if (i < count) {
        ctx.fillStyle = teamInfo.primary;
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = '#d4dce3';
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
        ctx.fill();
      }
    }
    ctx.restore();
  }

  drawBrassCorner(ctx, x, y, sx, sy) {
    ctx.save();
    ctx.strokeStyle = '#e7c470';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x, y + sy * 16);
    ctx.lineTo(x, y);
    ctx.lineTo(x + sx * 16, y);
    ctx.stroke();
    ctx.restore();
  }

  drawSheetPlaque(ctx, mv, state) {
    const iceCond = ICE_CONDITIONS[state.iceCondition] ?? ICE_CONDITIONS.club;
    const plaqueW = 310;
    const plaqueH = 22;
    const px = mv.iceLeft + mv.iceW * 0.5 - plaqueW * 0.5;
    const py = mv.iceTop - 32;

    ctx.save();
    ctx.fillStyle = '#2c221b';
    ctx.beginPath();
    ctx.roundRect(px, py, plaqueW, plaqueH, 5);
    ctx.fill();
    ctx.strokeStyle = '#d4a84f';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.font = '700 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f2dca0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fgzText = state.match.shotsPlayedInEnd < state.match.fgzStones ? ' · FGZ ACTIVE' : ' · OPEN PLAY';
    ctx.fillText(`SHEET A · ${iceCond.name.toUpperCase()}${fgzText}`, px + plaqueW * 0.5, py + plaqueH * 0.5 + 0.5);
    ctx.restore();
  }

  /** Draw pebbled ice, under-ice painted lines, Free Guard Zone highlight, and classic concentric house rings. */
  drawIceSurface(ctx, view, state, isLoupe) {
    const left = this.worldToPx(view, SHEET.X_MIN, -SHEET.HALF_WIDTH);
    const right = this.worldToPx(view, SHEET.X_MAX, SHEET.HALF_WIDTH);
    const w = right.x - left.x;
    const h = right.y - left.y;

    // 1. Pebbled ice base
    ctx.fillStyle = this.icePattern || PALETTE.iceBase;
    ctx.fillRect(left.x, left.y, w, h);

    // Subtle cool edge frost shading along sideboards
    const sideGrad = ctx.createLinearGradient(0, left.y, 0, right.y);
    sideGrad.addColorStop(0, 'rgba(130, 178, 212, 0.28)');
    sideGrad.addColorStop(0.14, 'rgba(255, 255, 255, 0.06)');
    sideGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.14)');
    sideGrad.addColorStop(0.86, 'rgba(255, 255, 255, 0.06)');
    sideGrad.addColorStop(1, 'rgba(130, 178, 212, 0.28)');
    ctx.fillStyle = sideGrad;
    ctx.fillRect(left.x, left.y, w, h);

    // 2. Active Free Guard Zone subtle frost-mint tint between far hog and tee (outside house)
    const fgzActive = state.match.shotsPlayedInEnd < state.match.fgzStones;
    if (fgzActive) {
      const fgzL = this.worldToPx(view, SHEET.FAR_HOG_X, -SHEET.HALF_WIDTH);
      const fgzR = this.worldToPx(view, SHEET.TEE_X, SHEET.HALF_WIDTH);
      ctx.save();
      ctx.fillStyle = 'rgba(54, 165, 132, 0.075)';
      ctx.fillRect(fgzL.x, fgzL.y, fgzR.x - fgzL.x, fgzR.y - fgzL.y);
      if (!isLoupe) {
        ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = 'rgba(26, 118, 92, 0.56)';
        ctx.textAlign = 'center';
        const fgMid = this.worldToPx(view, (SHEET.FAR_HOG_X + SHEET.TEE_X - SHEET.R_12) * 0.5, -SHEET.HALF_WIDTH + 0.38);
        ctx.fillText('FREE GUARD ZONE', fgMid.x, fgMid.y);
      }
      ctx.restore();
    }

    // 3. Subtle under-ice Alderglen club compass watermark mid-sheet
    if (!isLoupe) {
      const wm = this.worldToPx(view, 6.25, 0);
      ctx.save();
      ctx.globalAlpha = 0.11;
      ctx.strokeStyle = '#1f5380';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wm.x, wm.y, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(wm.x, wm.y, 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = '800 11px Georgia, serif';
      ctx.fillStyle = '#1b4770';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ALDERGLEN', wm.x, wm.y - 6);
      ctx.font = '600 9px Georgia, serif';
      ctx.fillText('EST. 1924', wm.x, wm.y + 8);
      ctx.restore();
    }

    // 4. Classic concentric under-ice House Rings (12-ft Scarlet, 8-ft White, 4-ft Royal Cobalt, Crisp Button)
    const tee = this.worldToPx(view, SHEET.TEE_X, SHEET.TEE_Y);
    const rings = [
      { r: SHEET.R_12, fill: 'rgba(206, 48, 56, 0.86)', stroke: 'rgba(130, 22, 28, 0.45)' },
      { r: SHEET.R_8, fill: 'rgba(244, 250, 255, 0.94)', stroke: 'rgba(40, 82, 124, 0.28)' },
      { r: SHEET.R_4, fill: 'rgba(30, 92, 174, 0.90)', stroke: 'rgba(16, 52, 108, 0.45)' },
      { r: SHEET.R_BUTTON, fill: '#f8fcff', stroke: 'rgba(24, 58, 98, 0.55)' },
    ];
    for (const rg of rings) {
      ctx.beginPath();
      ctx.arc(tee.x, tee.y, rg.r * view.scale, 0, Math.PI * 2);
      ctx.fillStyle = rg.fill;
      ctx.fill();
      ctx.lineWidth = isLoupe ? 1.8 : 1.2;
      ctx.strokeStyle = rg.stroke;
      ctx.stroke();
    }

    // Center button brass pin crosshair
    ctx.fillStyle = '#b98324';
    ctx.beginPath();
    ctx.arc(tee.x, tee.y, isLoupe ? 3.2 : 2.1, 0, Math.PI * 2);
    ctx.fill();

    // 5. Painted regulation sheet lines (drawn slightly translucent so they look frozen beneath clear ice!)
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
    ctx.lineWidth = isLoupe ? 1.5 : 1.1;
    ctx.beginPath();
    ctx.moveTo(clL.x, clL.y);
    ctx.lineTo(clR.x, clR.y);
    ctx.stroke();

    // Hog lines (thick painted crimson bands)
    if (!isLoupe) {
      drawVLine(SHEET.NEAR_HOG_X, PALETTE.hogInk, 4.2);
    }
    drawVLine(SHEET.FAR_HOG_X, PALETTE.hogInk, isLoupe ? 5.0 : 4.2);
    // Tee line & Back line
    drawVLine(SHEET.TEE_X, PALETTE.lineInk, isLoupe ? 1.5 : 1.1);
    drawVLine(SHEET.BACK_LINE_X, 'rgba(38, 66, 94, 0.72)', isLoupe ? 2.2 : 1.6);

    // Hack rubber footholds on the left
    if (!isLoupe) {
      const hack = this.worldToPx(view, SHEET.HACK_X, 0);
      ctx.fillStyle = '#2d3740';
      ctx.fillRect(hack.x - 5, hack.y - 11, 8, 7);
      ctx.fillRect(hack.x - 5, hack.y + 4, 8, 7);
    }
  }

  /** Render persistent swept melt-glaze fast lanes and organic criss-cross crystalline broom ribbons. */
  drawGlazeTrails(ctx, view, iceField, isLoupe) {
    if (!iceField) return;
    ctx.save();

    for (const trail of iceField.trails) {
      const pts = trail.points;
      if (pts.length < 2) continue;

      const isCurrent = trail === iceField.activeTrail;
      const ageFade = isCurrent ? 1.0 : Math.max(0.32, 0.72 - trail.endAge * 0.14);

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // 1. Soft wide frosted-glass melt ribbon
      ctx.beginPath();
      for (let i = 0; i < pts.length; i++) {
        const p = this.worldToPx(view, pts[i].x, pts[i].y);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = isCurrent
        ? `rgba(62, 182, 242, ${0.30 * ageFade})`
        : `rgba(82, 176, 224, ${0.19 * ageFade})`;
      ctx.lineWidth = (isLoupe ? 30 : 18) * (isCurrent ? 1.08 : 0.92);
      ctx.stroke();

      // 2. Inner specular water-film sheen
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.68 * ageFade})`;
      ctx.lineWidth = isLoupe ? 13 : 7.5;
      ctx.stroke();

      // 3. Organic continuous zig-zag broom-scrub wave (replaces rigid parallel bars!)
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const p = this.worldToPx(view, pt.x, pt.y);
        const perpX = -pt.dirY;
        const perpY = pt.dirX;
        const amp = (isLoupe ? 10.5 : 6.2) * (0.55 + pt.intensity * 0.45);
        const wave = Math.sin(i * 1.45) * amp;
        const zx = p.x + perpX * wave;
        const zy = p.y + perpY * wave;
        if (!started) {
          ctx.moveTo(zx, zy);
          started = true;
        } else {
          ctx.lineTo(zx, zy);
        }
      }
      const hasCarve = pts.some((pt) => pt.mode === 'carve');
      ctx.strokeStyle = hasCarve
        ? `rgba(232, 158, 28, ${0.55 * ageFade})`
        : `rgba(34, 152, 226, ${0.52 * ageFade})`;
      ctx.lineWidth = isLoupe ? 3.0 : 2.0;
      ctx.stroke();

      // 4. Subtle secondary fine frost bristle shimmer offset in opposite phase
      ctx.beginPath();
      started = false;
      for (let i = 0; i < pts.length; i++) {
        const pt = pts[i];
        const p = this.worldToPx(view, pt.x, pt.y);
        const perpX = -pt.dirY;
        const perpY = pt.dirX;
        const amp = (isLoupe ? 8.0 : 4.6) * (0.55 + pt.intensity * 0.45);
        const wave = Math.cos(i * 1.45) * amp;
        const zx = p.x + perpX * wave;
        const zy = p.y + perpY * wave;
        if (!started) {
          ctx.moveTo(zx, zy);
          started = true;
        } else {
          ctx.lineTo(zx, zy);
        }
      }
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.72 * ageFade})`;
      ctx.lineWidth = isLoupe ? 1.8 : 1.2;
      ctx.stroke();
    }

    ctx.restore();
  }

  /** Draw curved aiming previews (AIM phase) or live unswept-vs-swept bend comparison (DELIVER phase). */
  drawAimOrLivePaths(ctx, view, state, isLoupe) {
    ctx.save();

    // A. AIM PHASE: Show curved unswept line, full-sweep carry envelope, first-hit deflection, and Skip's Broom
    if (state.phase === 'AIM' && state.aimPreview) {
      const { unswept, swept } = state.aimPreview;
      const teamColor = TEAMS[state.match.currentTurn].primary;

      // Swept Carry Envelope (soft cyan dashed curve showing how far sweeping carries & straightens!)
      if (swept && swept.points.length > 1) {
        ctx.beginPath();
        for (let i = 0; i < swept.points.length; i++) {
          const p = this.worldToPx(view, swept.points[i].x, swept.points[i].y);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = 'rgba(26, 156, 224, 0.50)';
        ctx.lineWidth = isLoupe ? 3.2 : 2.2;
        ctx.setLineDash([6, 6]);
        ctx.stroke();
        ctx.setLineDash([]);

        // Swept endpoint ghost ring
        const sEnd = this.worldToPx(view, swept.endX, swept.endY);
        ctx.beginPath();
        ctx.arc(sEnd.x, sEnd.y, SHEET.STONE_R * view.scale, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(26, 156, 224, 0.55)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Natural Unswept Curl Trajectory (solid bright team-tinted line)
      if (unswept && unswept.points.length > 1) {
        ctx.beginPath();
        for (let i = 0; i < unswept.points.length; i++) {
          const p = this.worldToPx(view, unswept.points[i].x, unswept.points[i].y);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = teamColor;
        ctx.globalAlpha = 0.86;
        ctx.lineWidth = isLoupe ? 3.8 : 2.6;
        ctx.setLineDash([10, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;

        // Resting ghost stone circle at predicted landing/impact spot
        const endPt = this.worldToPx(view, unswept.endX, unswept.endY);
        const rad = SHEET.STONE_R * view.scale;
        ctx.beginPath();
        ctx.arc(endPt.x, endPt.y, rad, 0, Math.PI * 2);
        ctx.fillStyle = state.match.currentTurn === 'red' ? 'rgba(204, 45, 52, 0.18)' : 'rgba(224, 166, 25, 0.20)';
        ctx.fill();
        ctx.strokeStyle = teamColor;
        ctx.lineWidth = 2.2;
        ctx.stroke();

        // Impact vector preview if aimed at another stone!
        if (unswept.firstHit) {
          const hit = unswept.firstHit;
          const tPt = this.worldToPx(view, hit.targetX, hit.targetY);
          const arrowLen = Math.min(2.2, hit.speed * 0.34) * view.scale;
          ctx.strokeStyle = '#d93829';
          ctx.lineWidth = isLoupe ? 3.4 : 2.4;
          ctx.beginPath();
          ctx.moveTo(tPt.x, tPt.y);
          ctx.lineTo(tPt.x + hit.nx * arrowLen, tPt.y + hit.ny * arrowLen);
          ctx.stroke();

          // Arrowhead
          const ax = tPt.x + hit.nx * arrowLen;
          const ay = tPt.y + hit.ny * arrowLen;
          const ang = Math.atan2(hit.ny, hit.nx);
          ctx.fillStyle = '#d93829';
          ctx.beginPath();
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax - Math.cos(ang - 0.45) * 9, ay - Math.sin(ang - 0.45) * 9);
          ctx.lineTo(ax - Math.cos(ang + 0.45) * 9, ay - Math.sin(ang + 0.45) * 9);
          ctx.closePath();
          ctx.fill();
        }

        // Skip's Broom reticle placed on target line
        this.drawSkipBroomReticle(ctx, endPt.x, endPt.y, state.aim.turn, isLoupe);
      }
    }

    // B. DELIVER PHASE: Show stone's curved path so far + live Unswept Coast Ghost vs Swept Line Bend!
    if (state.phase === 'DELIVER' && state.activeStone && state.activeStone.active) {
      const st = state.activeStone;
      // Trail behind moving stone
      if (st.path && st.path.length > 1) {
        ctx.beginPath();
        for (let i = 0; i < st.path.length; i++) {
          const p = this.worldToPx(view, st.path[i].x, st.path[i].y);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = st.team === 'red' ? 'rgba(204, 45, 52, 0.36)' : 'rgba(218, 154, 18, 0.42)';
        ctx.lineWidth = isLoupe ? 4 : 2.5;
        ctx.stroke();
      }

      // Live coast-unswept vs swept-now divergence preview
      if (state.liveFinish && !st.hitAny) {
        const { coast, active } = state.liveFinish;
        // Faint grey-blue dashed coasting line (where stone would stop if you STOP sweeping)
        if (coast && coast.points.length > 1) {
          ctx.beginPath();
          for (let i = 0; i < coast.points.length; i++) {
            const p = this.worldToPx(view, coast.points[i].x, coast.points[i].y);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.strokeStyle = 'rgba(46, 86, 122, 0.42)';
          ctx.lineWidth = isLoupe ? 2.4 : 1.7;
          ctx.setLineDash([5, 5]);
          ctx.stroke();
          ctx.setLineDash([]);

          const cEnd = this.worldToPx(view, coast.endX, coast.endY);
          ctx.beginPath();
          ctx.arc(cEnd.x, cEnd.y, SHEET.STONE_R * view.scale * 0.92, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(46, 86, 122, 0.56)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([3, 3]);
          ctx.stroke();
          ctx.setLineDash([]);

          if (!isLoupe && state.sweepIntensity > 0.08 && Math.abs(state.liveFinish.carryDeltaM) > 0.25) {
            const labelY = cEnd.y + SHEET.STONE_R * view.scale + 13;
            ctx.fillStyle = 'rgba(244, 250, 255, 0.88)';
            ctx.beginPath();
            ctx.roundRect(cEnd.x - 32, labelY - 7, 64, 14, 4);
            ctx.fill();
            ctx.font = '800 9px "Segoe UI", system-ui, sans-serif';
            ctx.fillStyle = '#254866';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('NO SWEEP', cEnd.x, labelY);
          }
        }

        // Bright glowing active swept projection when actively sweeping!
        if (state.sweepIntensity > 0.08 && active && active.points.length > 1) {
          const isCarve = state.sweepMode === 'carve';
          ctx.beginPath();
          for (let i = 0; i < active.points.length; i++) {
            const p = this.worldToPx(view, active.points[i].x, active.points[i].y);
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          }
          ctx.strokeStyle = isCarve ? 'rgba(226, 146, 22, 0.85)' : 'rgba(18, 152, 228, 0.85)';
          ctx.lineWidth = isLoupe ? 3.2 : 2.3;
          ctx.stroke();

          const aEnd = this.worldToPx(view, active.endX, active.endY);
          ctx.beginPath();
          ctx.arc(aEnd.x, aEnd.y, SHEET.STONE_R * view.scale, 0, Math.PI * 2);
          ctx.strokeStyle = isCarve ? '#e09218' : '#1298e4';
          ctx.lineWidth = 2.2;
          ctx.stroke();

          // Clean non-overlapping live bend callout badge pinned near upper edge of ice with leader line
          if (!isLoupe && Math.abs(state.liveFinish.carryDeltaM) > 0.15) {
            const tag = isCarve
              ? `CARVE CURL ${Math.abs(state.liveFinish.lateralDeltaCm)}cm`
              : `SWEEP +${state.liveFinish.carryDeltaM.toFixed(1)}m · ${Math.abs(state.liveFinish.lateralDeltaCm)}cm LINE`;
            const tx = Math.min(view.iceLeft + view.iceW - 96, Math.max(view.iceLeft + 96, aEnd.x - 10));
            const ty = view.iceTop + 17;

            // Thin crisp leader line connecting callout pill to swept endpoint
            ctx.strokeStyle = isCarve ? 'rgba(196, 114, 14, 0.7)' : 'rgba(18, 128, 200, 0.7)';
            ctx.lineWidth = 1.4;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(tx, ty + 10);
            ctx.lineTo(aEnd.x, aEnd.y - SHEET.STONE_R * view.scale);
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.fillStyle = isCarve ? 'rgba(128, 74, 8, 0.94)' : 'rgba(12, 86, 138, 0.94)';
            ctx.beginPath();
            ctx.roundRect(tx - 86, ty - 10, 172, 20, 10);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.font = '800 10px "Segoe UI", system-ui, sans-serif';
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(tag, tx, ty + 0.5);
          }
        }
      }
    }

    ctx.restore();
  }

  drawSkipBroomReticle(ctx, x, y, turn, isLoupe) {
    ctx.save();
    ctx.translate(x, y);
    const sz = isLoupe ? 1.15 : 0.85;
    ctx.scale(sz, sz);

    // Broom head pad resting on ice
    ctx.fillStyle = '#1f2b36';
    ctx.beginPath();
    ctx.roundRect(-4, -14, 8, 28, 3);
    ctx.fill();
    ctx.strokeStyle = '#f2cc70';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Angled broom shaft extending up-right
    ctx.strokeStyle = '#c89b3c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(18, -22);
    ctx.stroke();

    // Curved spin direction chevron beside reticle
    ctx.strokeStyle = '#15426b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (turn >= 0) {
      ctx.arc(0, 0, 20, -0.5, 0.85, false);
    } else {
      ctx.arc(0, 0, 20, 0.5, -0.85, true);
    }
    ctx.stroke();
    ctx.restore();
  }

  /** Draw every granite stone, FGZ badges, live counting halos, and animated dual sweepers. */
  drawStonesAndSweepers(ctx, view, state, house, isLoupe) {
    const countingSet = new Set(house.countingIds);
    const fgzActive = state.match.shotsPlayedInEnd < state.match.fgzStones;

    // 1. Caliper measurement rings in House Loupe (or during END_SUMMARY / MATCH_OVER on main sheet too)
    if ((isLoupe || state.phase === 'END_SUMMARY' || state.phase === 'MATCH_OVER') && house.measurements.length > 0) {
      this.drawCaliperRings(ctx, view, house, isLoupe);
    }

    // 2. Preview stone poised in the hack during AIM phase
    if (!isLoupe && state.phase === 'AIM') {
      const hackPt = this.worldToPx(view, SHEET.RELEASE_X, 0);
      this.drawSingleStone(
        ctx,
        hackPt.x,
        hackPt.y,
        SHEET.STONE_R * view.scale,
        state.match.currentTurn,
        state.aim.aimAngle,
        false,
        0,
        false,
      );
      // Animated spin arrow around ready stone
      ctx.save();
      ctx.strokeStyle = TEAMS[state.match.currentTurn].primary;
      ctx.lineWidth = 2;
      ctx.beginPath();
      const sr = SHEET.STONE_R * view.scale + 5.5;
      if (state.aim.turn >= 0) {
        ctx.arc(hackPt.x, hackPt.y, sr, -0.7, 1.0, false);
      } else {
        ctx.arc(hackPt.x, hackPt.y, sr, 0.7, -1.0, true);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 3. All active stones on the sheet
    for (const s of state.stones) {
      if (!s.active) continue;
      const pt = this.worldToPx(view, s.x, s.y);
      const rad = SHEET.STONE_R * view.scale;
      const isCounting = countingSet.has(s.id);
      const countRank = isCounting ? house.countingIds.indexOf(s.id) + 1 : 0;
      const isProtectedGuard = fgzActive && isInFreeGuardZone(s);

      this.drawSingleStone(ctx, pt.x, pt.y, rad, s.team, s.angle, isCounting, countRank, isProtectedGuard, isLoupe);
    }

    // 4. Animated dual sweepers gliding alongside the active moving stone
    if (state.phase === 'DELIVER' && state.activeStone && state.activeStone.active && state.activeStone.moving && !state.activeStone.hitAny) {
      this.drawSweepers(ctx, view, state.activeStone, state.sweepIntensity, state.sweepMode, state.animTime, isLoupe);
    }
  }

  drawSingleStone(ctx, px, py, rad, team, angle, isCounting, countRank, isProtectedGuard, isLoupe = false) {
    ctx.save();

    // Soft grounded shadow beneath granite running band
    ctx.fillStyle = 'rgba(22, 44, 68, 0.30)';
    ctx.beginPath();
    ctx.ellipse(px + 2.2, py + 3.4, rad * 1.02, rad * 0.96, 0, 0, Math.PI * 2);
    ctx.fill();

    // Golden halo pulse for currently counting house stones
    if (isCounting) {
      ctx.beginPath();
      ctx.arc(px, py, rad + (isLoupe ? 4.5 : 3.2), 0, Math.PI * 2);
      ctx.strokeStyle = team === 'red' ? '#ff595e' : '#ffca3a';
      ctx.lineWidth = isLoupe ? 3.2 : 2.4;
      ctx.stroke();
    }

    // Subtle mint shield ring for FGZ-protected guards
    if (isProtectedGuard) {
      ctx.beginPath();
      ctx.arc(px, py, rad + 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(24, 152, 114, 0.85)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Pre-baked speckled granite & goose-neck handle sprite
    const sprite = team === 'red' ? this.textures.stoneRed : this.textures.stoneYellow;
    ctx.translate(px, py);
    ctx.rotate(angle);
    const drawSize = rad * 2.22;
    ctx.drawImage(sprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
    ctx.restore();

    // Counting rank badge (+1, +2, +3) cleanly offset at upper-right of counting stones
    if (isCounting && countRank > 0) {
      const bx = px + rad * 0.82;
      const by = py - rad * 0.82;
      const br = isLoupe ? 10 : 7.8;
      ctx.save();
      ctx.fillStyle = team === 'red' ? '#b81d24' : '#c98a00';
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.font = `800 ${isLoupe ? 10 : 8.5}px "Segoe UI", system-ui, sans-serif`;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`+${countRank}`, bx, by + 0.5);
      ctx.restore();
    }
  }

  /** Draw animated top-down sweeping crew brushing dynamically ahead of the running stone. */
  drawSweepers(ctx, view, stone, sweepIntensity, sweepMode, animTime, isLoupe) {
    const speed = Math.hypot(stone.vx, stone.vy);
    if (speed < 0.08) return;
    const dirX = stone.vx / speed;
    const dirY = stone.vy / speed;
    const perpX = -dirY;
    const perpY = dirX;
    const teamInfo = TEAMS[stone.team];
    const active = sweepIntensity > 0.06;

    // Rapid scrubbing oscillation when actively sweeping
    const scrub = active ? Math.sin(animTime * (28 + sweepIntensity * 14)) * 0.28 : 0;
    const broomFront = this.worldToPx(view, stone.x + dirX * 0.44 + perpX * scrub, stone.y + dirY * 0.44 + perpY * scrub);

    // Draw 2 sweepers (top & bottom of running stone; in 'carve' mode lead sweeper shifts to curl side)
    const sides = [-1, 1];
    for (const side of sides) {
      const leadOffset = side === -1 ? 0.36 : 0.14;
      const latOffset = side * (active ? 0.62 : 0.78);
      const wx = stone.x + dirX * leadOffset + perpX * latOffset;
      const wy = stone.y + dirY * leadOffset + perpY * latOffset;
      const sp = this.worldToPx(view, wx, wy);
      const s = isLoupe ? 1.32 : 0.92;

      ctx.save();
      // Broom shaft from sweeper hands directly to active brush head ahead of stone
      const targetX = active ? broomFront.x + perpX * side * 3 : sp.x + dirX * 14 * s - perpX * side * 9 * s;
      const targetY = active ? broomFront.y + perpY * side * 3 : sp.y + dirY * 14 * s - perpY * side * 9 * s;

      ctx.strokeStyle = active ? (sweepMode === 'carve' ? '#e8a228' : '#26465c') : '#596d7d';
      ctx.lineWidth = 2.6 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sp.x, sp.y);
      ctx.lineTo(targetX, targetY);
      ctx.stroke();

      // Broom pad head scrubbing the ice
      ctx.save();
      ctx.translate(targetX, targetY);
      ctx.rotate(Math.atan2(dirY, dirX) + Math.PI * 0.5);
      ctx.fillStyle = active ? (sweepMode === 'carve' ? '#e09a1e' : teamInfo.primary) : '#384652';
      ctx.beginPath();
      ctx.roundRect(-7 * s, -2.5 * s, 14 * s, 5 * s, 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // Sweeper torso (top-down jacket shoulders)
      ctx.translate(sp.x, sp.y);
      ctx.rotate(Math.atan2(dirY, dirX));
      ctx.fillStyle = 'rgba(20, 34, 48, 0.25)';
      ctx.beginPath();
      ctx.ellipse(1.5, 2.5, 7 * s, 10.5 * s, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = teamInfo.primary;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.2 * s, 9.8 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = teamInfo.dark;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Sweeper head / knit beanie
      ctx.fillStyle = '#f4ead8';
      ctx.beginPath();
      ctx.arc(1.5 * s, 0, 4.4 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#33414d';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }
  }

  /** Draw precision brass caliper measurement arcs from button to counting stones and nearest opponent stone. */
  drawCaliperRings(ctx, view, house, isLoupe) {
    const tee = this.worldToPx(view, SHEET.TEE_X, SHEET.TEE_Y);
    const showCount = Math.min(house.measurements.length, 4);
    ctx.save();
    for (let i = 0; i < showCount; i++) {
      const m = house.measurements[i];
      const isCounting = house.countingIds.includes(m.id);
      const isCutoff = house.firstOppDist !== null && Math.abs(m.dist - house.firstOppDist) < 1e-4;
      if (!isCounting && !isCutoff) continue;

      const rPx = m.dist * view.scale;
      ctx.beginPath();
      ctx.arc(tee.x, tee.y, rPx, 0, Math.PI * 2);
      ctx.strokeStyle = isCounting
        ? (m.team === 'red' ? 'rgba(218, 42, 50, 0.56)' : 'rgba(216, 152, 10, 0.62)')
        : 'rgba(32, 54, 78, 0.42)';
      ctx.lineWidth = isCounting ? (isLoupe ? 1.8 : 1.4) : 1.2;
      ctx.setLineDash(isCounting ? [5, 4] : [2, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Distance label placed cleanly along the caliper arc outside stone overlap
      if (isLoupe && i < 3) {
        const pt = this.worldToPx(view, m.x, m.y);
        const ang = Math.atan2(pt.y - tee.y, pt.x - tee.x) + (i % 2 === 0 ? -0.58 : 0.58);
        const labelR = Math.max(rPx + 14, 34);
        const lx = tee.x + Math.cos(ang) * labelR;
        const ly = tee.y + Math.sin(ang) * labelR;
        ctx.fillStyle = 'rgba(18, 30, 42, 0.88)';
        ctx.beginPath();
        ctx.roundRect(lx - 21, ly - 8, 42, 16, 4);
        ctx.fill();
        ctx.strokeStyle = isCounting ? 'rgba(246, 210, 118, 0.7)' : 'rgba(180, 204, 224, 0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.font = '800 9.5px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = isCounting ? '#ffe6a3' : '#d6e7f4';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${m.cm}cm`, lx, ly + 0.5);
      }
    }
    ctx.restore();
  }

  drawEffectsInView(ctx, view) {
    ctx.save();
    for (const r of this.shockRings) {
      const p = this.worldToPx(view, r.x, r.y);
      const alpha = Math.max(0, r.life / r.maxLife);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r.radius * view.scale, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 224, 128, ${alpha * 0.92})`;
      ctx.lineWidth = 2.2 + r.strength * 3.0 * alpha;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(p.x, p.y, r.radius * view.scale * 0.72, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.8})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    for (const pt of this.particles) {
      const p = this.worldToPx(view, pt.x, pt.y);
      const alpha = Math.max(0, Math.min(1, pt.life / pt.maxLife));
      ctx.fillStyle = pt.glow;
      ctx.globalAlpha = alpha * 0.65;
      ctx.beginPath();
      ctx.arc(p.x, p.y, pt.size * 1.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = pt.color;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, pt.size * 0.75, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** Soft diagonal morning sunlight shafts from the alpine pavilion skylight. */
  drawSkylightBeams(ctx, mv) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const beamXs = [mv.iceLeft + 140, mv.iceLeft + 410, mv.iceLeft + 650];
    for (const bx of beamXs) {
      const g = ctx.createLinearGradient(bx, mv.iceTop, bx + 90, mv.iceTop + mv.iceH);
      g.addColorStop(0, 'rgba(255, 248, 220, 0.14)');
      g.addColorStop(0.5, 'rgba(255, 250, 232, 0.06)');
      g.addColorStop(1, 'rgba(255, 248, 220, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(bx, mv.iceTop);
      ctx.lineTo(bx + 78, mv.iceTop);
      ctx.lineTo(bx + 152, mv.iceTop + mv.iceH);
      ctx.lineTo(bx + 68, mv.iceTop + mv.iceH);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  /** Draw right-hand synchronized 2.0x House Tactical Zoom Loupe. */
  drawHouseLoupePanel(ctx, state, house) {
    const lv = this.loupeView;
    const p = lv.panel;

    ctx.save();
    // Timber & slate panel frame
    ctx.fillStyle = '#1e2a34';
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, p.h, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(222, 186, 114, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Header strip
    ctx.fillStyle = '#2c221b';
    ctx.beginPath();
    ctx.roundRect(p.x + 1, p.y + 1, p.w - 2, 34, [11, 11, 0, 0]);
    ctx.fill();

    ctx.font = '800 12px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f2dca0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('HOUSE ZOOM · 2.0×', p.x + 14, p.y + 18);

    // Live sitting score badge on top right of Loupe header
    const sitText = house.scoringTeam
      ? `SIT +${house.points} ${TEAMS[house.scoringTeam].name}`
      : 'OPEN HOUSE';
    const sitColor = house.scoringTeam ? TEAMS[house.scoringTeam].primary : '#4b6478';
    ctx.fillStyle = sitColor;
    ctx.beginPath();
    ctx.roundRect(p.x + p.w - 116, p.y + 7, 104, 22, 11);
    ctx.fill();
    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(sitText, p.x + p.w - 64, p.y + 18.5);

    // Clipped Loupe Ice Viewport
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(lv.boxX, lv.boxY, lv.boxW, lv.boxH, 8);
    ctx.clip();

    this.drawIceSurface(ctx, lv, state, true);
    this.drawGlazeTrails(ctx, lv, state.iceField, true);
    this.drawAimOrLivePaths(ctx, lv, state, true);
    this.drawStonesAndSweepers(ctx, lv, state, house, true);
    this.drawEffectsInView(ctx, lv);

    // Subtle click-to-aim hint in bottom corner of Loupe during AIM
    if (state.phase === 'AIM') {
      ctx.fillStyle = 'rgba(20, 32, 44, 0.72)';
      ctx.beginPath();
      ctx.roundRect(lv.boxX + 8, lv.boxY + lv.boxH - 24, 152, 18, 5);
      ctx.fill();
      ctx.font = '600 9.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#e8f3fb';
      ctx.textAlign = 'left';
      ctx.fillText('CLICK HOUSE TO AIM BROOM', lv.boxX + 15, lv.boxY + lv.boxH - 14.5);
    }

    ctx.restore();

    ctx.strokeStyle = 'rgba(212, 168, 79, 0.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(lv.boxX, lv.boxY, lv.boxW, lv.boxH, 8);
    ctx.stroke();

    ctx.restore();
  }

  /** Draw bottom-right Tactical Skip Call & Live Physics Telemetry Card. */
  drawTelemetryPanel(ctx, state, house) {
    const p = LAYOUT.TELEMETRY_PANEL;
    ctx.save();

    ctx.fillStyle = '#1b2630';
    ctx.beginPath();
    ctx.roundRect(p.x, p.y, p.w, p.h, 12);
    ctx.fill();
    ctx.strokeStyle = 'rgba(222, 186, 114, 0.50)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Header row: Active Skip Call
    const turnTeam = TEAMS[state.match.currentTurn];
    ctx.fillStyle = turnTeam.primary;
    ctx.beginPath();
    ctx.roundRect(p.x + 12, p.y + 11, 8, 22, 4);
    ctx.fill();

    ctx.font = '800 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#f2dca0';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.skipCallHeader || `${turnTeam.name} TO DELIVER`, p.x + 27, p.y + 17);

    ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = '#d7e6f2';
    ctx.fillText(state.skipCallDetail || 'Aim on sheet or House Zoom · Hold Space to Sweep', p.x + 27, p.y + 32);

    // Divider
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x + 12, p.y + 46);
    ctx.lineTo(p.x + p.w - 12, p.y + 46);
    ctx.stroke();

    // 3 Crisp Telemetry Tiles: Shot Speed / Turn, Glaze Lane, Shot Rock Caliper
    const tileW = (p.w - 36) / 3;
    const tileY = p.y + 54;
    const tileH = 60;

    const activeSpd =
      state.activeStone && state.activeStone.active
        ? Math.hypot(state.activeStone.vx, state.activeStone.vy)
        : state.phase === 'AIM' || state.phase === 'AI_THINK'
          ? state.aimSpeed || 0
          : 0;
    const turnText =
      state.phase === 'MATCH_OVER' || state.phase === 'END_SUMMARY'
        ? 'AT REST'
        : (state.activeStone ? Math.sign(state.activeStone.omega || 1) : state.aim.turn) >= 0
          ? 'IN-TURN ↻'
          : 'OUT-TURN ↺';
    const glazePct = state.iceField ? state.iceField.getAverageLaneGlaze() : 0;
    const shotDistText = house.shotRock ? `${house.shotRock.cm} cm` : '—';
    const shotTeamText = house.shotRock ? `${TEAMS[house.shotRock.team].name} #1` : 'EMPTY';

    const tiles = [
      { label: 'VELOCITY', val: `${activeSpd.toFixed(1)} m/s`, sub: turnText, accent: '#75c4f0' },
      { label: 'GLAZE LANE', val: `${glazePct}%`, sub: glazePct > 0 ? 'FAST TRACK' : 'FRESH PEBBLE', accent: '#6be0c2' },
      { label: 'SHOT ROCK', val: shotDistText, sub: shotTeamText, accent: house.shotRock ? TEAMS[house.shotRock.team].bright : '#9bb4c7' },
    ];

    tiles.forEach((t, idx) => {
      const tx = p.x + 12 + idx * (tileW + 6);
      ctx.fillStyle = 'rgba(13, 21, 28, 0.72)';
      ctx.beginPath();
      ctx.roundRect(tx, tileY, tileW, tileH, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.stroke();

      ctx.font = '700 9.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#8fa9be';
      ctx.textAlign = 'center';
      ctx.fillText(t.label, tx + tileW * 0.5, tileY + 13);

      ctx.font = '800 15px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = t.accent;
      ctx.fillText(t.val, tx + tileW * 0.5, tileY + 32);

      ctx.font = '700 9.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = '#d3e3ef';
      ctx.fillText(t.sub, tx + tileW * 0.5, tileY + 49);
    });

    ctx.restore();
  }
}
