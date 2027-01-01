// Fixed-timestep curling physics engine:
// - Stribeck velocity-dependent ice friction coupled with persistent IceField glaze & live sweeping
// - Asymmetric granite curl with authentic late-break finish
// - Multi-pass rigid-body granite-on-granite elastic collisions with tangential spin transfer
// - Hog-line, back-line, and sideline out-of-bounds detection
// - Exact trajectory & full-shot rollout simulator shared by aim preview and AI Skip

import { SHEET, PHYSICS } from './config.js';

export function weightToSpeed(weight) {
  const w = Math.max(0, Math.min(1, weight));
  // Fine surgical sensitivity across Guard -> Button -> Back 8 (w <= 0.65),
  // then crisp ramp into Takeout and Peel velocities (w > 0.65).
  if (w <= 0.65) {
    // 0.00 -> 3.62 m/s, 0.22 -> 4.28 m/s (Guard), 0.50 -> 4.98 m/s (Button), 0.65 -> 5.34 m/s (Back 12)
    return PHYSICS.MIN_SPEED + w * 2.68;
  }
  const t = (w - 0.65) / 0.35;
  const base65 = PHYSICS.MIN_SPEED + 0.65 * 2.68;
  return base65 + (PHYSICS.MAX_SPEED - base65) * (0.65 * t + 0.35 * t * t);
}

export function speedToWeight(speed) {
  const base65 = PHYSICS.MIN_SPEED + 0.65 * 2.68;
  const s = Math.max(PHYSICS.MIN_SPEED, Math.min(PHYSICS.MAX_SPEED, speed));
  if (s <= base65) {
    return (s - PHYSICS.MIN_SPEED) / 2.68;
  }
  const norm = (s - base65) / (PHYSICS.MAX_SPEED - base65);
  const disc = 0.65 * 0.65 + 4 * 0.35 * norm;
  const t = (-0.65 + Math.sqrt(disc)) / (2 * 0.35);
  return Math.max(0, Math.min(1, 0.65 + 0.35 * t));
}

export function estimateHogSplitSec(weight, iceMuMult = 1.0) {
  const v0 = weightToSpeed(weight);
  // Real WCF curling hog-to-hog timing runs ~14.2s for button draws down to ~8.2s for peels
  const norm = (v0 - PHYSICS.MIN_SPEED) / (PHYSICS.MAX_SPEED - PHYSICS.MIN_SPEED);
  const raw = 16.4 - norm * 8.2 + (iceMuMult - 1.0) * 3.0;
  return Math.max(7.8, Math.min(17.5, raw));
}

export function createStone({ id, team, x, y, vx = 0, vy = 0, omega = 0, active = true }) {
  return {
    id,
    team,
    x,
    y,
    vx,
    vy,
    omega,
    angle: Math.atan2(vy, vx || 1),
    active,
    moving: Math.hypot(vx, vy) > PHYSICS.STOP_SPEED,
    crossedHog: x - SHEET.STONE_R >= SHEET.FAR_HOG_X,
    hitAny: false,
    outReason: null,
    fadeAlpha: 1,
    path: [{ x, y }],
    sweptDistance: 0,
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({
    id: s.id,
    team: s.team,
    x: s.x,
    y: s.y,
    vx: s.vx,
    vy: s.vy,
    omega: s.omega,
    angle: s.angle,
    active: s.active,
    moving: s.moving,
    crossedHog: s.crossedHog,
    hitAny: s.hitAny,
    outReason: s.outReason,
    fadeAlpha: s.fadeAlpha,
    path: [],
    sweptDistance: 0,
  }));
}

export function createDeliveredStone({ id, team, aimAngle, weight, turn }) {
  const speed = weightToSpeed(weight);
  const clampedAngle = Math.max(-PHYSICS.MAX_AIM_ANGLE, Math.min(PHYSICS.MAX_AIM_ANGLE, aimAngle));
  const vx = Math.cos(clampedAngle) * speed;
  const vy = Math.sin(clampedAngle) * speed;
  // turn: +1 = In-Turn (CW, curls toward +Y), -1 = Out-Turn (CCW, curls toward -Y)
  const omega = (turn >= 0 ? 1 : -1) * PHYSICS.BASE_SPIN_RAD;

  return createStone({
    id,
    team,
    x: SHEET.RELEASE_X,
    y: 0,
    vx,
    vy,
    omega,
    active: true,
  });
}

/**
 * Advance all active stones by a fixed timestep `dt`.
 * Returns collision and boundary events generated during this substep.
 */
export function stepPhysics(stones, iceField, options = {}) {
  const dt = options.dt ?? PHYSICS.DT;
  const shooterId = options.shooterId ?? -1;
  const sweepIntensity = options.sweepIntensity ?? 0;
  const sweepMode = options.sweepMode ?? 'carry';
  const iceMuMult = options.iceMuMult ?? 1.0;
  const iceCurlMult = options.iceCurlMult ?? 1.0;
  const sunBands = options.sunBands ?? null;
  const recordVisual = options.recordVisual ?? false;
  const collisions = [];
  const removals = [];

  // 1. Apply ice friction, asymmetric curl, and integrate positions
  for (const s of stones) {
    if (!s.active) continue;
    const speed = Math.hypot(s.vx, s.vy);
    if (speed <= PHYSICS.STOP_SPEED) {
      s.vx = 0;
      s.vy = 0;
      s.omega *= Math.max(0, 1 - 4.0 * dt);
      if (Math.abs(s.omega) < 0.04) s.omega = 0;
      s.moving = false;
      continue;
    }

    s.moving = true;
    const dirX = s.vx / speed;
    const dirY = s.vy / speed;

    const isSweptStone = s.id === shooterId && sweepIntensity > 0.02 && !s.hitAny && s.x >= SHEET.NEAR_HOG_X * 0.72;
    if (isSweptStone && iceField) {
      iceField.applySweep(s.x, s.y, dirX, dirY, sweepIntensity, dt, recordVisual, sweepMode);
      s.sweptDistance += speed * dt * sweepIntensity;
    }

    const surface = iceField
      ? iceField.getSurfaceFactors(s.x, s.y, isSweptStone ? sweepIntensity : 0, sweepMode)
      : { dragMult: 1, curlMult: 1, glaze: 0 };

    // Stribeck-like pebble friction + optional warm skylight sunband glide bonus
    let sunGlideMult = 1.0;
    if (sunBands && sunBands.length) {
      for (const band of sunBands) {
        if (s.x >= band.x0 && s.x <= band.x1) {
          sunGlideMult = 1 - band.glideBonus;
          break;
        }
      }
    }
    const lowSpeedTerm = PHYSICS.MU_LOW_SPEED_BOOST / (1 + (speed / PHYSICS.MU_LOW_SPEED_SCALE) ** 2);
    const mu = PHYSICS.MU_BASE * iceMuMult * sunGlideMult * (1 + lowSpeedTerm) * surface.dragMult;
    const decel = mu * PHYSICS.GRAVITY;

    // Asymmetric curl perpendicular to motion: (+dirY -> right for +omega when moving +X)
    // Perpendicular right-hand vector of (dirX, dirY) in canvas coords (+X right, +Y down) is (-dirY, +dirX)
    let curlAccel = 0;
    if (Math.abs(s.omega) > 0.04) {
      const spinSign = Math.sign(s.omega);
      const spinMag = Math.pow(Math.min(3.5, Math.abs(s.omega)), 0.65);
      // Late-break curl intensifies as speed drops toward 0.6..2.2 m/s, tapers cleanly to 0 at stop
      const slowFade = Math.min(1, speed / 0.25);
      curlAccel =
        spinSign *
        PHYSICS.CURL_COEFF *
        iceCurlMult *
        spinMag *
        (1 / (PHYSICS.CURL_SPEED_FLOOR + PHYSICS.CURL_SPEED_DAMP * speed)) *
        slowFade *
        surface.curlMult;
    }

    const nextSpeed = Math.max(0, speed - decel * dt);
    const perpX = -dirY;
    const perpY = dirX;

    s.vx = dirX * nextSpeed + perpX * curlAccel * dt;
    s.vy = dirY * nextSpeed + perpY * curlAccel * dt;

    // Gentle rotational drag
    s.omega *= Math.max(0, 1 - PHYSICS.SPIN_DECAY * dt);
    s.angle += s.omega * dt;

    s.x += s.vx * dt;
    s.y += s.vy * dt;

    if (!s.crossedHog && s.x - SHEET.STONE_R >= SHEET.FAR_HOG_X) {
      s.crossedHog = true;
    }

    if (recordVisual && s.path) {
      const prev = s.path[s.path.length - 1];
      if (!prev || Math.hypot(s.x - prev.x, s.y - prev.y) >= 0.14) {
        s.path.push({ x: s.x, y: s.y });
      }
    }
  }

  // 2. Iterative granite-on-granite rigid-body collisions (3 passes prevents multi-rock overlap)
  const minDist = SHEET.STONE_R * 2;
  const minDistSq = minDist * minDist;

  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < stones.length; i++) {
      const a = stones[i];
      if (!a.active) continue;
      for (let j = i + 1; j < stones.length; j++) {
        const b = stones[j];
        if (!b.active) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= minDistSq || distSq < 1e-10) continue;

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;

        // Positional separation
        a.x -= nx * overlap * 0.502;
        a.y -= ny * overlap * 0.502;
        b.x += nx * overlap * 0.502;
        b.y += ny * overlap * 0.502;

        // Relative velocity along contact normal
        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const velAlongNormal = rvx * nx + rvy * ny;
        if (velAlongNormal >= 0) continue;

        const jn = -(1 + PHYSICS.RESTITUTION) * velAlongNormal * 0.5;
        a.vx -= jn * nx;
        a.vy -= jn * ny;
        b.vx += jn * nx;
        b.vy += jn * ny;

        // Tangential gear-effect impulse & spin coupling
        const tx = -ny;
        const ty = nx;
        const relTan = rvx * tx + rvy * ty - (a.omega + b.omega) * SHEET.STONE_R * 0.45;
        const maxJt = PHYSICS.TANGENTIAL_FRICTION * Math.abs(jn);
        const jt = Math.max(-maxJt, Math.min(maxJt, -relTan * 0.22));
        a.vx -= jt * tx;
        a.vy -= jt * ty;
        b.vx += jt * tx;
        b.vy += jt * ty;
        const spinDelta = (jt / SHEET.STONE_R) * 0.65;
        a.omega -= spinDelta;
        b.omega -= spinDelta;

        a.hitAny = true;
        b.hitAny = true;
        a.moving = true;
        b.moving = true;

        if (pass === 0 && Math.abs(velAlongNormal) > 0.08) {
          collisions.push({
            x: (a.x + b.x) * 0.5,
            y: (a.y + b.y) * 0.5,
            impulse: Math.abs(velAlongNormal),
            nx,
            ny,
            aId: a.id,
            bId: b.id,
            aTeam: a.team,
            bTeam: b.team,
          });
        }
      }
    }
  }

  // 3. Out-of-bounds checks (sidelines & back line)
  for (const s of stones) {
    if (!s.active) continue;
    const hitSideline = Math.abs(s.y) + SHEET.STONE_R >= SHEET.HALF_WIDTH;
    const pastBackLine = s.x - SHEET.STONE_R > SHEET.BACK_LINE_X;
    if (hitSideline || pastBackLine) {
      s.active = false;
      s.moving = false;
      s.outReason = pastBackLine ? 'backline' : 'sideline';
      removals.push({ stone: s, reason: s.outReason });
    }
  }

  const anyMoving = stones.some((s) => s.active && (s.moving || Math.hypot(s.vx, s.vy) > PHYSICS.STOP_SPEED));
  return { anyMoving, collisions, removals };
}

/**
 * Predict curved stone trajectory from hack using the exact physics integrator.
 * Returns both unswept and full-swept paths so players can read exact weight and sweep bend.
 */
export function predictAimPaths({
  aimAngle,
  weight,
  turn,
  existingStones = [],
  iceField = null,
  iceMuMult = 1.0,
  iceCurlMult = 1.0,
  maxX = SHEET.BACK_LINE_X + 0.5,
}) {
  function trace(sweepLevel, sweepMode = 'carry') {
    const stone = createDeliveredStone({ id: 9999, team: 'red', aimAngle, weight, turn });
    const simField = iceField ? iceField.cloneForRollout() : null;
    const points = [{ x: stone.x, y: stone.y }];
    let firstHit = null;
    let steps = 0;

    while (steps < 1200) {
      steps++;
      const prevX = stone.x;
      const prevY = stone.y;
      stepPhysics([stone], simField, {
        dt: PHYSICS.DT,
        shooterId: stone.id,
        sweepIntensity: sweepLevel,
        sweepMode,
        iceMuMult,
        iceCurlMult,
        recordVisual: false,
      });

      // Check hypothetical first collision against resting stones
      if (!firstHit) {
        const minDist = SHEET.STONE_R * 2;
        for (const other of existingStones) {
          if (!other.active) continue;
          const d = Math.hypot(stone.x - other.x, stone.y - other.y);
          if (d <= minDist) {
            const nx = (other.x - stone.x) / (d || 1);
            const ny = (other.y - stone.y) / (d || 1);
            firstHit = {
              x: stone.x,
              y: stone.y,
              targetId: other.id,
              targetTeam: other.team,
              targetX: other.x,
              targetY: other.y,
              nx,
              ny,
              speed: Math.hypot(stone.vx, stone.vy),
            };
            break;
          }
        }
      }

      if (steps % 4 === 0 || !stone.moving || !stone.active || firstHit) {
        points.push({ x: stone.x, y: stone.y });
      }
      if (!stone.active || !stone.moving || stone.x > maxX || firstHit) break;
      if (Math.hypot(stone.x - prevX, stone.y - prevY) < 1e-5 && steps > 10) break;
    }

    return {
      points,
      endX: stone.x,
      endY: stone.y,
      inPlay: stone.active && stone.x - SHEET.STONE_R >= SHEET.FAR_HOG_X && stone.x - SHEET.STONE_R <= SHEET.BACK_LINE_X,
      firstHit,
    };
  }

  return {
    unswept: trace(0, 'carry'),
    swept: trace(0.92, 'carry'),
    carved: trace(0.85, 'carve'),
  };
}

/**
 * Predict remaining trajectory from an active moving stone's current state:
 * compares coasting unswept vs active carry/carve sweeping for live HUD & ice bend visuals.
 */
export function predictLiveFinish(
  activeStone,
  allStones,
  iceField,
  iceMuMult = 1.0,
  iceCurlMult = 1.0,
  sweepIntensity = 0,
  sweepMode = 'carry',
  sunBands = null,
) {
  if (!activeStone || !activeStone.active || !activeStone.moving) return null;

  function traceFromCurrent(swLevel, swMode) {
    const simStones = cloneStones(allStones);
    const stone = simStones.find((s) => s.id === activeStone.id);
    if (!stone) return null;
    const simField = iceField ? iceField.cloneForRollout() : null;
    const pts = [{ x: stone.x, y: stone.y }];
    let steps = 0;
    while (steps < 900) {
      steps++;
      const res = stepPhysics(simStones, simField, {
        dt: PHYSICS.DT,
        shooterId: stone.id,
        sweepIntensity: !stone.hitAny ? swLevel : 0,
        sweepMode: swMode,
        iceMuMult,
        iceCurlMult,
        sunBands,
        recordVisual: false,
      });
      if (steps % 5 === 0 || !res.anyMoving || !stone.active) {
        pts.push({ x: stone.x, y: stone.y });
      }
      if (!res.anyMoving) break;
    }

    // Compute exact projected house scoring for this stopping outcome
    const inHouse = [];
    for (const s of simStones) {
      if (!s.active) continue;
      if (s.id === stone.id && !s.crossedHog && !s.hitAny) continue;
      const d = Math.hypot(s.x - SHEET.TEE_X, s.y - SHEET.TEE_Y);
      if (d <= SHEET.R_12 + SHEET.STONE_R) inHouse.push({ team: s.team, dist: d });
    }
    inHouse.sort((a, b) => a.dist - b.dist);
    let scoringTeam = null;
    let points = 0;
    if (inHouse.length > 0) {
      scoringTeam = inHouse[0].team;
      const oppFirst = inHouse.find((h) => h.team !== scoringTeam);
      const cut = oppFirst ? oppFirst.dist : Infinity;
      points = inHouse.filter((h) => h.team === scoringTeam && h.dist < cut).length;
    }

    return {
      points: pts,
      endX: stone.x,
      endY: stone.y,
      active: stone.active,
      scoringTeam,
      scorePoints: points,
    };
  }

  const coast = traceFromCurrent(0, 'carry');
  const active = sweepIntensity > 0.05 ? traceFromCurrent(sweepIntensity, sweepMode) : coast;
  if (!coast || !active) return null;

  return {
    coast,
    active,
    carryDeltaM: active.endX - coast.endX,
    lateralDeltaCm: Math.round((active.endY - coast.endY) * 100),
  };
}

/**
 * Solve aim angle & weight to deliver a draw smoothly to target (tx, ty) given turn direction.
 * Used both for click-to-aim convenience and AI Skip candidate generation.
 */
export function solveDrawToPoint(tx, ty, turn, iceField = null, iceMuMult = 1.0, iceCurlMult = 1.0) {
  const clampedX = Math.max(SHEET.FAR_HOG_X + 0.55, Math.min(SHEET.BACK_LINE_X - 0.15, tx));
  const clampedY = Math.max(-SHEET.HALF_WIDTH + 0.45, Math.min(SHEET.HALF_WIDTH - 0.45, ty));

  // Initial geometric estimate compensating for expected curl
  const dx = clampedX - SHEET.RELEASE_X;
  const estCurl = (turn >= 0 ? 1 : -1) * 0.96 * iceCurlMult * Math.pow(dx / (SHEET.TEE_X - SHEET.RELEASE_X), 1.35);
  let angle = Math.atan2(clampedY - estCurl, dx);
  let weight = Math.max(0.14, Math.min(0.82, ((dx - 6.8) / 13.8) * Math.sqrt(iceMuMult)));

  for (let iter = 0; iter < 5; iter++) {
    const res = predictAimPaths({ aimAngle: angle, weight, turn, iceField, iceMuMult, iceCurlMult, existingStones: [] }).unswept;
    const errX = clampedX - res.endX;
    const errY = clampedY - res.endY;
    if (Math.hypot(errX, errY) < 0.04) break;

    weight = Math.max(0.08, Math.min(0.92, weight + errX * 0.042));
    angle = Math.max(-PHYSICS.MAX_AIM_ANGLE, Math.min(PHYSICS.MAX_AIM_ANGLE, angle + Math.atan2(errY, Math.max(4, dx)) * 0.88));
  }

  return { aimAngle: angle, weight };
}

/**
 * Run a complete deterministic forward rollout of a single shot against current stones.
 * Used by AI Skip to evaluate real takeouts, freezes, raises, double takeouts, and FGZ legality.
 */
export function simulateFullShot({
  stones,
  iceField,
  team,
  stoneId,
  aimAngle,
  weight,
  turn,
  sweepPlan = 0,
  sweepMode = 'carry',
  iceMuMult = 1.0,
  iceCurlMult = 1.0,
}) {
  const simStones = cloneStones(stones);
  const simField = iceField ? iceField.cloneForRollout() : null;
  const delivered = createDeliveredStone({ id: stoneId, team, aimAngle, weight, turn });
  simStones.push(delivered);

  let steps = 0;
  let totalCollisions = 0;
  while (steps < 1300) {
    steps++;
    const activeSweep =
      sweepPlan > 0 && delivered.active && !delivered.hitAny && delivered.x > SHEET.NEAR_HOG_X && delivered.x < SHEET.TEE_X + 0.5
        ? sweepPlan
        : 0;
    const res = stepPhysics(simStones, simField, {
      dt: PHYSICS.DT,
      shooterId: delivered.id,
      sweepIntensity: activeSweep,
      sweepMode,
      iceMuMult,
      iceCurlMult,
      recordVisual: false,
    });
    totalCollisions += res.collisions.length;
    if (!res.anyMoving) break;
  }

  if (delivered.active && !delivered.crossedHog && !delivered.hitAny) {
    delivered.active = false;
    delivered.outReason = 'hogline';
  }

  return {
    stones: simStones,
    delivered,
    collisions: totalCollisions,
  };
}
