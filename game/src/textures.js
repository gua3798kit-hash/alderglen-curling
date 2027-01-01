// Offscreen procedural texture bakery for Alderglen Pavilion v2:
// - Ultra-crisp 160x160 speckled Ailsa Craig granite stones (Crimson #d82b34 & Burnished Gold #ebb014)
//   with chamfered striking bands, high-contrast team collars, glossy goose-neck handles & brass center bolts
// - Strictly seamless 256x256 micro-pebbled glacial ice surface
// - Strictly seamless 256x128 honey-birch (timberDeck) & weathered cedar/walnut (darkTimberDeck) plank textures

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

const STONE_PALETTES = {
  red: {
    rim: '#ffced0',
    bright: '#fb555e',
    primary: '#d82b34',
    deep: '#9e151d',
    dark: '#5d090f',
    seed: 192411,
  },
  yellow: {
    rim: '#fff5c2',
    bright: '#ffe366',
    primary: '#ebb014',
    deep: '#b57b05',
    dark: '#694302',
    seed: 192422,
  },
};

/**
 * Bake an ultra-crisp 160x160 top-down Ailsa Craig granite curling stone sprite
 * with the sculpted goose-neck handle pointing along +X so spin & team identity pop
 * unmistakably at both 1280x720 and 256x144 contact-sheet scale.
 */
function bakeGraniteStone(teamKey) {
  const size = 160;
  const cx = size / 2;
  const cy = size / 2;
  const r = 70;
  const pal = STONE_PALETTES[teamKey] ?? STONE_PALETTES.red;
  const rand = mulberry32(pal.seed);

  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');

  // 1. Turned blue-grey Ailsa Craig granite body
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  const bodyGrad = ctx.createRadialGradient(cx - 20, cy - 22, 6, cx, cy, r * 1.04);
  bodyGrad.addColorStop(0.0, '#dde6f0');
  bodyGrad.addColorStop(0.45, '#aebbc8');
  bodyGrad.addColorStop(0.74, '#778594');
  bodyGrad.addColorStop(0.90, '#4a5663');
  bodyGrad.addColorStop(1.0, '#2a333c');
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, 0, size, size);

  // Rich mineral granite speckles (mica, quartz, cool feldspar)
  for (let i = 0; i < 620; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = Math.sqrt(rand()) * (r - 1);
    const px = cx + Math.cos(ang) * rad;
    const py = cy + Math.sin(ang) * rad;
    const w = 0.9 + rand() * 2.4;
    const h = 0.9 + rand() * 2.2;
    const pick = rand();
    if (pick < 0.36) {
      ctx.fillStyle = `rgba(26, 34, 42, ${0.26 + rand() * 0.24})`;
    } else if (pick < 0.72) {
      ctx.fillStyle = `rgba(244, 250, 255, ${0.28 + rand() * 0.26})`;
    } else if (pick < 0.92) {
      ctx.fillStyle = `rgba(88, 114, 138, ${0.24 + rand() * 0.20})`;
    } else {
      ctx.fillStyle = `rgba(198, 184, 162, ${0.22 + rand() * 0.16})`;
    }
    ctx.fillRect(px - w * 0.5, py - h * 0.5, w, h);
  }

  // Dark chamfered granite striking band around outer edge
  ctx.beginPath();
  ctx.arc(cx, cy, r - 4.2, 0, Math.PI * 2);
  ctx.lineWidth = 9.5;
  ctx.strokeStyle = 'rgba(30, 38, 47, 0.56)';
  ctx.stroke();

  // Inner chamfer ridge dividing striking band from polished top crown
  ctx.beginPath();
  ctx.arc(cx, cy, r - 9.2, 0, Math.PI * 2);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(230, 242, 252, 0.35)';
  ctx.stroke();

  // Subtle top-left catchlight across striking bevel
  ctx.beginPath();
  ctx.arc(cx, cy, r - 3.6, -Math.PI * 0.85, -Math.PI * 0.20);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = 'rgba(242, 249, 255, 0.42)';
  ctx.stroke();

  // Polished dome crown sheen
  const crownGrad = ctx.createRadialGradient(cx - 18, cy - 20, 3, cx, cy, r * 0.82);
  crownGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.42)');
  crownGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.06)');
  crownGrad.addColorStop(1.0, 'rgba(12, 18, 26, 0.22)');
  ctx.fillStyle = crownGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Crisp outer ink rim for clean separation on white ice & colored rings
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.lineWidth = 2.8;
  ctx.strokeStyle = '#1b242e';
  ctx.stroke();

  // 2. High-contrast enameled team collar ring (chunky & unmistakable at thumbnail scale)
  const collarR = r * 0.685; // 48px
  ctx.save();
  // Subtle collar cast shadow onto granite shoulder
  ctx.beginPath();
  ctx.arc(cx + 1.2, cy + 2.0, collarR + 1.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(16, 22, 30, 0.34)';
  ctx.fill();

  const collarGrad = ctx.createRadialGradient(cx - 13, cy - 15, 6, cx, cy, collarR);
  collarGrad.addColorStop(0.0, pal.bright);
  collarGrad.addColorStop(0.58, pal.primary);
  collarGrad.addColorStop(0.88, pal.deep);
  collarGrad.addColorStop(1.0, pal.dark);
  ctx.beginPath();
  ctx.arc(cx, cy, collarR, 0, Math.PI * 2);
  ctx.fillStyle = collarGrad;
  ctx.fill();

  // Glossy specular crescent along upper-left of collar
  ctx.beginPath();
  ctx.arc(cx, cy, collarR - 3.2, -Math.PI * 0.84, -Math.PI * 0.22);
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
  ctx.stroke();

  // Crisp outer collar outline
  ctx.beginPath();
  ctx.arc(cx, cy, collarR, 0, Math.PI * 2);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = pal.dark;
  ctx.stroke();
  ctx.restore();

  // Recessed brushed metallic/granite inner cup
  const dishR = r * 0.425; // 29.75px
  ctx.save();
  const dishGrad = ctx.createRadialGradient(cx + 5, cy + 6, 4, cx, cy, dishR);
  dishGrad.addColorStop(0.0, '#eef4f9');
  dishGrad.addColorStop(0.72, '#cfd9e3');
  dishGrad.addColorStop(1.0, '#9aa8b6');
  ctx.beginPath();
  ctx.arc(cx, cy, dishR, 0, Math.PI * 2);
  ctx.fillStyle = dishGrad;
  ctx.fill();

  // Inner lip shadow (gives physical concave depth)
  ctx.beginPath();
  ctx.arc(cx, cy, dishR - 1.5, -Math.PI * 0.9, Math.PI * 0.12);
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = 'rgba(20, 28, 38, 0.32)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, dishR, 0, Math.PI * 2);
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = 'rgba(22, 30, 40, 0.56)';
  ctx.stroke();
  ctx.restore();

  // 3. Sculpted glossy goose-neck handle (aligned along +X for vivid spin readability)
  const traceHandlePath = (ox, oy) => {
    ctx.beginPath();
    // Rounded rear hub collar -> slightly waisted goose-neck -> sculpted ergonomic front grip
    ctx.moveTo(cx - 14 + ox, cy - 8.5 + oy);
    ctx.bezierCurveTo(
      cx - 2 + ox, cy - 10.5 + oy,
      cx + 12 + ox, cy - 7.8 + oy,
      cx + 26 + ox, cy - 9.2 + oy,
    );
    ctx.lineTo(cx + 42 + ox, cy - 9.2 + oy);
    ctx.arc(cx + 42 + ox, cy + oy, 9.2, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.lineTo(cx + 26 + ox, cy + 9.2 + oy);
    ctx.bezierCurveTo(
      cx + 12 + ox, cy + 7.8 + oy,
      cx - 2 + ox, cy + 10.5 + oy,
      cx - 14 + ox, cy + 8.5 + oy,
    );
    ctx.arc(cx - 14 + ox, cy + oy, 8.5, Math.PI * 0.5, -Math.PI * 0.5);
    ctx.closePath();
  };

  ctx.save();
  // Grounded handle cast shadow
  traceHandlePath(2.5, 4.6);
  ctx.fillStyle = 'rgba(12, 18, 26, 0.40)';
  ctx.fill();

  // Subtle dark mounting base washer under handle pivot
  ctx.beginPath();
  ctx.arc(cx, cy, 13.2, 0, Math.PI * 2);
  ctx.fillStyle = '#36414c';
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.stroke();

  // Glossy cylindrical goose-neck handle fill
  const handleGrad = ctx.createLinearGradient(cx, cy - 10, cx, cy + 10);
  handleGrad.addColorStop(0.0, pal.rim);
  handleGrad.addColorStop(0.24, pal.bright);
  handleGrad.addColorStop(0.68, pal.primary);
  handleGrad.addColorStop(1.0, pal.dark);
  traceHandlePath(0, 0);
  ctx.fillStyle = handleGrad;
  ctx.fill();
  ctx.lineWidth = 2.0;
  ctx.strokeStyle = pal.dark;
  ctx.stroke();

  // Crisp glossy specular streak along upper ridge of handle
  ctx.fillStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.beginPath();
  ctx.roundRect(cx - 3, cy - 6.0, 44, 3.6, 2);
  ctx.fill();

  // Bright specular catchlight dot on front handle nose
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.beginPath();
  ctx.ellipse(cx + 44.5, cy - 3.6, 3.2, 1.8, -0.35, 0, Math.PI * 2);
  ctx.fill();

  // Machined gleaming brass center mounting bolt
  const boltGrad = ctx.createRadialGradient(cx - 2.2, cy - 2.2, 1.0, cx, cy, 7.2);
  boltGrad.addColorStop(0.0, '#fff7cc');
  boltGrad.addColorStop(0.45, '#ecc362');
  boltGrad.addColorStop(0.85, '#b68324');
  boltGrad.addColorStop(1.0, '#6a480d');
  ctx.beginPath();
  ctx.arc(cx, cy, 6.8, 0, Math.PI * 2);
  ctx.fillStyle = boltGrad;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#4e3308';
  ctx.stroke();

  // Subtle brass bolt center bevel glint
  ctx.beginPath();
  ctx.arc(cx - 1.6, cy - 1.6, 2.0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
  ctx.fill();
  ctx.restore();

  return canvas;
}

/** Bake a strictly seamless 256x256 tileable micro-pebbled glacial ice texture. */
function bakeIcePebblePattern() {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(48271);

  ctx.fillStyle = '#ebf6fd';
  ctx.fillRect(0, 0, size, size);

  const drawWrapped = (x, y, margin, drawFn) => {
    const xs = [x];
    const ys = [y];
    if (x < margin) xs.push(x + size);
    if (x > size - margin) xs.push(x - size);
    if (y < margin) ys.push(y + size);
    if (y > size - margin) ys.push(y - size);
    for (const xx of xs) {
      for (const yy of ys) {
        drawFn(xx, yy);
      }
    }
  };

  // Subtle seamless glacial depth mottling
  for (let i = 0; i < 38; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 18 + rand() * 40;
    const isLight = i % 2 === 0;
    drawWrapped(x, y, rad + 2, (xx, yy) => {
      const g = ctx.createRadialGradient(xx, yy, 2, xx, yy, rad);
      g.addColorStop(0, isLight ? 'rgba(255, 255, 255, 0.36)' : 'rgba(176, 215, 238, 0.22)');
      g.addColorStop(1, 'rgba(235, 246, 253, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(xx, yy, rad, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Fine frozen water-droplet micro-pebble grain (seamless)
  for (let i = 0; i < 1050; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.55 + rand() * 1.15;
    const isHighlight = rand() > 0.46;
    const color = isHighlight ? 'rgba(255, 255, 255, 0.58)' : 'rgba(142, 188, 216, 0.28)';
    drawWrapped(x, y, r + 2, (xx, yy) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(xx, yy, r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Tactile larger crystalline water-pebble droplets with tiny shadow + glint
  for (let i = 0; i < 110; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.1 + rand() * 0.9;
    drawWrapped(x, y, r + 3, (xx, yy) => {
      ctx.fillStyle = 'rgba(124, 174, 206, 0.24)';
      ctx.beginPath();
      ctx.arc(xx + 0.7, yy + 0.8, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.beginPath();
      ctx.arc(xx, yy, r * 0.75, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  // Seamless longitudinal resurfacer sheen micro-streaks
  ctx.lineWidth = 1;
  for (let i = 0; i < 28; i++) {
    const y = rand() * size;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(176, 214, 236, 0.16)' : 'rgba(255, 255, 255, 0.26)';
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  return canvas;
}

/** Bake strictly seamless horizontal timber planks (shared core for light honey-birch & dark weathered dock timber). */
function bakeWoodPlankPattern({ baseRgb, variance, grainColor, highlightColor, seamColor, nailColor, frostStreak, seed }) {
  const w = 256;
  const h = 128;
  const canvas = makeCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(seed);

  ctx.fillStyle = `rgb(${baseRgb[0]},${baseRgb[1]},${baseRgb[2]})`;
  ctx.fillRect(0, 0, w, h);

  const rows = 6;
  const plankH = h / rows;

  for (let row = 0; row < rows; row++) {
    const y = row * plankH;
    const tint = (rand() - 0.5) * variance;
    const r = Math.min(248, Math.max(24, Math.round(baseRgb[0] + tint)));
    const g = Math.min(232, Math.max(20, Math.round(baseRgb[1] + tint * 0.82)));
    const b = Math.min(210, Math.max(16, Math.round(baseRgb[2] + tint * 0.65)));

    // Subtle top-to-bottom bevel shading across each plank
    const pGrad = ctx.createLinearGradient(0, y, 0, y + plankH);
    pGrad.addColorStop(0.0, `rgb(${Math.min(255, r + 9)},${Math.min(255, g + 8)},${Math.min(255, b + 6)})`);
    pGrad.addColorStop(0.18, `rgb(${r},${g},${b})`);
    pGrad.addColorStop(0.88, `rgb(${Math.max(0, r - 6)},${Math.max(0, g - 6)},${Math.max(0, b - 5)})`);
    pGrad.addColorStop(1.0, `rgb(${Math.max(0, r - 14)},${Math.max(0, g - 12)},${Math.max(0, b - 10)})`);
    ctx.fillStyle = pGrad;
    ctx.fillRect(0, y, w, plankH);

    // Strictly periodic wood grain waves so horizontal tiling is 100% seamless
    ctx.lineWidth = 1;
    for (let s = 0; s < 5; s++) {
      const gy = y + 2.8 + s * ((plankH - 5.2) / 4.4);
      const amp = 0.6 + rand() * 1.4;
      const freq = rand() > 0.5 ? 1 : 2;
      const phase = rand() * Math.PI * 2;
      ctx.strokeStyle = s === 2 && frostStreak ? frostStreak : grainColor;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const yy = gy + Math.sin((x / w) * Math.PI * 2 * freq + phase) * amp;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }

    // Occasional subtle wood knot ring
    if (rand() < 0.45) {
      const kx = 28 + rand() * (w - 56);
      const ky = y + plankH * (0.34 + rand() * 0.34);
      ctx.strokeStyle = grainColor;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(kx, ky, 5.5 + rand() * 4, 2.2 + rand() * 1.2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Top specular edge highlight along plank bevel
    ctx.fillStyle = highlightColor;
    ctx.fillRect(0, y + 0.5, w, 1.0);

    // Plank seam groove
    ctx.fillStyle = seamColor;
    ctx.fillRect(0, y + plankH - 1.3, w, 1.3);

    // Staggered vertical end-butt joint with twin countersunk deck nails
    const buttX = ((row * 97 + 43) % (w - 36)) + 18;
    ctx.fillStyle = seamColor;
    ctx.fillRect(buttX, y, 1.3, plankH);

    ctx.fillStyle = nailColor;
    for (const dx of [-5, 6]) {
      ctx.beginPath();
      ctx.arc(buttX + dx, y + plankH * 0.30, 1.25, 0, Math.PI * 2);
      ctx.arc(buttX + dx, y + plankH * 0.72, 1.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return canvas;
}

/** Bake sunlit honey-birch pavilion timber planks for Glasshouse decking. */
function bakeTimberDeckPattern() {
  return bakeWoodPlankPattern({
    baseRgb: [204, 158, 104],
    variance: 20,
    grainColor: 'rgba(118, 74, 34, 0.16)',
    highlightColor: 'rgba(255, 240, 206, 0.28)',
    seamColor: 'rgba(78, 47, 20, 0.46)',
    nailColor: 'rgba(112, 74, 28, 0.52)',
    frostStreak: null,
    seed: 99173,
  });
}

/** Bake weathered dark cedar/walnut dock & chalet timber planks for Boathouse, Lodge & Grand Hall. */
function bakeDarkTimberDeckPattern() {
  return bakeWoodPlankPattern({
    baseRgb: [94, 68, 48],
    variance: 18,
    grainColor: 'rgba(32, 20, 12, 0.26)',
    highlightColor: 'rgba(196, 174, 148, 0.14)',
    seamColor: 'rgba(22, 14, 9, 0.62)',
    nailColor: 'rgba(28, 22, 18, 0.65)',
    frostStreak: 'rgba(195, 218, 236, 0.11)',
    seed: 77419,
  });
}

export function createTextureBank() {
  return {
    stoneRed: bakeGraniteStone('red'),
    stoneYellow: bakeGraniteStone('yellow'),
    icePebble: bakeIcePebblePattern(),
    timberDeck: bakeTimberDeckPattern(),
    darkTimberDeck: bakeDarkTimberDeckPattern(),
  };
}
