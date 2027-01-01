// Offscreen procedural texture bakery for Alderglen Pavilion:
// - Speckled Ailsa Craig granite stones (Crimson Red & Highland Yellow) with sculpted goose-neck handles
// - Micro-pebbled glacial ice tile
// - Honey-birch pavilion boardwalk planks

import { TEAMS } from './config.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Bake a high-DPI top-down curling granite stone sprite with handle oriented along +X. */
function bakeGraniteStone(teamKey) {
  const size = 128;
  const cx = size / 2;
  const cy = size / 2;
  const r = 56;
  const team = TEAMS[teamKey];
  const rand = mulberry32(teamKey === 'red' ? 19241 : 19242);

  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');

  // 1. Outer bevelled granite body
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  const bodyGrad = ctx.createRadialGradient(cx - 14, cy - 16, 6, cx, cy, r);
  bodyGrad.addColorStop(0, '#c8d2dc');
  bodyGrad.addColorStop(0.58, '#8d99a6');
  bodyGrad.addColorStop(0.84, '#5a6672');
  bodyGrad.addColorStop(1, '#39434d');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, 0, size, size);

  // Mineral granite speckles
  for (let i = 0; i < 380; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand()) * r;
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    const sz = 0.8 + rand() * 2.1;
    const shade = rand();
    ctx.fillStyle =
      shade < 0.4
        ? 'rgba(32, 40, 48, 0.36)'
        : shade < 0.78
          ? 'rgba(235, 244, 252, 0.35)'
          : 'rgba(92, 114, 134, 0.28)';
    ctx.fillRect(px, py, sz, sz);
  }

  // Polished dark striking band around perimeter
  ctx.beginPath();
  ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
  ctx.lineWidth = 7.5;
  ctx.strokeStyle = 'rgba(42, 51, 60, 0.52)';
  ctx.stroke();

  // Inner polished granite crown highlight
  const crownGrad = ctx.createRadialGradient(cx - 12, cy - 12, 2, cx, cy, r * 0.72);
  crownGrad.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
  crownGrad.addColorStop(0.7, 'rgba(255, 255, 255, 0.04)');
  crownGrad.addColorStop(1, 'rgba(0, 0, 0, 0.16)');
  ctx.fillStyle = crownGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.78, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp granite rim outline
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = '#252e37';
  ctx.stroke();

  // 2. Team color collar ring (makes red vs yellow unmistakable even at thumbnail scale!)
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.63, 0, Math.PI * 2);
  const ringGrad = ctx.createRadialGradient(cx - 8, cy - 10, 4, cx, cy, r * 0.64);
  ringGrad.addColorStop(0, team.bright);
  ringGrad.addColorStop(0.65, team.primary);
  ringGrad.addColorStop(1, team.dark);
  ctx.fillStyle = ringGrad;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = team.dark;
  ctx.stroke();

  // Recessed inner metallic dish
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = '#dde5ec';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(20, 28, 36, 0.45)';
  ctx.stroke();

  // 3. Sculpted goose-neck handle (points along +X so rotation is vividly legible!)
  ctx.save();
  // Drop shadow of handle
  ctx.fillStyle = 'rgba(15, 20, 28, 0.34)';
  ctx.beginPath();
  ctx.roundRect(cx - 10, cy - 7 + 3, 46, 14, 7);
  ctx.fill();

  // Handle grip body
  const handleGrad = ctx.createLinearGradient(cx - 10, cy - 8, cx - 10, cy + 8);
  handleGrad.addColorStop(0, team.rim);
  handleGrad.addColorStop(0.28, team.bright);
  handleGrad.addColorStop(0.75, team.primary);
  handleGrad.addColorStop(1, team.dark);
  ctx.fillStyle = handleGrad;
  ctx.beginPath();
  ctx.roundRect(cx - 11, cy - 7.5, 46, 15, 7.5);
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = team.dark;
  ctx.stroke();

  // Specular highlight stripe on top of handle
  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.beginPath();
  ctx.roundRect(cx - 4, cy - 4.5, 32, 3.2, 2);
  ctx.fill();

  // Center brass mounting bolt
  ctx.beginPath();
  ctx.arc(cx, cy, 5.2, 0, Math.PI * 2);
  ctx.fillStyle = '#e4be6c';
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = '#6f5218';
  ctx.stroke();
  ctx.restore();

  return canvas;
}

/** Bake a seamless tileable micro-pebbled ice surface texture. */
function bakeIcePebblePattern() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(48271);

  ctx.fillStyle = '#e9f5fc';
  ctx.fillRect(0, 0, size, size);

  // Subtle glacial ice depth mottling
  for (let i = 0; i < 42; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 16 + rand() * 44;
    const g = ctx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, i % 2 === 0 ? 'rgba(255, 255, 255, 0.34)' : 'rgba(182, 218, 239, 0.22)');
    g.addColorStop(1, 'rgba(233, 245, 252, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine frozen water-droplet pebble dots
  for (let i = 0; i < 920; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.6 + rand() * 1.15;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255, 255, 255, 0.52)' : 'rgba(148, 192, 218, 0.26)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Faint longitudinal ice-blade / scraper sheen lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 24; i++) {
    const y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  return canvas;
}

/** Bake sunlit honey-birch pavilion timber planks for the arena deck. */
function bakeTimberDeckPattern() {
  const w = 256;
  const h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(99173);

  ctx.fillStyle = '#c59965';
  ctx.fillRect(0, 0, w, h);

  const plankH = 21.33;
  for (let row = 0; row < 6; row++) {
    const y = row * plankH;
    const tint = (rand() - 0.5) * 18;
    const r = Math.min(240, Math.max(140, Math.round(196 + tint)));
    const g = Math.min(210, Math.max(105, Math.round(150 + tint * 0.8)));
    const b = Math.min(160, Math.max(70, Math.round(99 + tint * 0.6)));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, w, plankH - 1);

    // Subtle wood grain waves
    ctx.strokeStyle = 'rgba(116, 74, 34, 0.14)';
    ctx.lineWidth = 1;
    for (let s = 0; s < 4; s++) {
      const gy = y + 3 + s * 4.5;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(w * 0.33, gy + (rand() - 0.5) * 3, w * 0.66, gy + (rand() - 0.5) * 3, w, gy);
      ctx.stroke();
    }

    // Plank seam
    ctx.fillStyle = 'rgba(84, 52, 24, 0.42)';
    ctx.fillRect(0, y + plankH - 1.2, w, 1.2);

    // Vertical end-butt joint
    const buttX = ((row * 97 + 41) % (w - 30)) + 15;
    ctx.fillRect(buttX, y, 1.2, plankH);
  }

  return canvas;
}

export function createTextureBank() {
  return {
    stoneRed: bakeGraniteStone('red'),
    stoneYellow: bakeGraniteStone('yellow'),
    icePebble: bakeIcePebblePattern(),
    timberDeck: bakeTimberDeckPattern(),
  };
}
