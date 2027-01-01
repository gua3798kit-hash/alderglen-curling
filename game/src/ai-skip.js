// Rollout-based Tactical AI Skip for Alderglen Rink.
// Evaluates candidate curling plays (Button Draw, Come-Around, Center/Corner Guard, Freeze,
// Hit-and-Roll, Open Takeout, Double Takeout, Guard Peel) using real physics rollouts
// with full Free Guard Zone legality and Hammer strategy awareness.

import { SHEET, PHYSICS, AI_LEVELS } from './config.js';
import { solveDrawToPoint, simulateFullShot } from './physics.js';
import {
  otherTeam,
  distToButton,
  isInHouse,
  isInFreeGuardZone,
  evaluateHouse,
  capturePreShotState,
  enforcePostShotRules,
} from './rules.js';

/** Estimate straight-line + slight curl compensation angle to strike a stationary target stone. */
function solveHitAngle(targetX, targetY, offsetY, weight, turn) {
  const dx = targetX - SHEET.RELEASE_X;
  const dy = targetY + offsetY;
  // Faster takeout stones curl much less than draws
  const curlComp = (turn >= 0 ? 1 : -1) * (weight > 0.85 ? 0.14 : 0.28) * Math.pow(dx / (SHEET.TEE_X - SHEET.RELEASE_X), 1.25);
  const angle = Math.atan2(dy - curlComp, dx);
  return Math.max(-PHYSICS.MAX_AIM_ANGLE, Math.min(PHYSICS.MAX_AIM_ANGLE, angle));
}

/**
 * Evaluate the tactical value of a post-shot board from `team`'s perspective.
 */
function scoreBoardPosition(stones, team, match) {
  const opp = otherTeam(team);
  const house = evaluateHouse(stones);
  const hasHammer = match.hammer === team;
  const rocksLeftTotal = match.stonesLeft.red + match.stonesLeft.yellow - 1;
  const isLastRock = rocksLeftTotal <= 0;

  let value = 0;

  // 1. Direct points currently sitting in the house (dominant on late rocks)
  const lateBoost = isLastRock ? 6.5 : rocksLeftTotal <= 2 ? 2.6 : 1.35;
  if (house.scoringTeam === team) {
    value += house.points * 12 * lateBoost;
  } else if (house.scoringTeam === opp) {
    value -= house.points * 13 * lateBoost;
  } else if (hasHammer && !isLastRock) {
    // Keeping a clean house with hammer is mildly favorable (blank-end option)
    value += 2.2;
  }

  // 2. Proximity & 4-foot control
  for (const s of stones) {
    if (!s.active) continue;
    const d = distToButton(s);
    const inH = d <= SHEET.R_12 + SHEET.STONE_R;
    if (inH) {
      const proximity = Math.max(0, 1 - d / (SHEET.R_12 + SHEET.STONE_R));
      const fourFootBonus = d <= SHEET.R_4 + SHEET.STONE_R ? 5.2 : 0;
      const frontOfTeeBonus = s.x <= SHEET.TEE_X + 0.18 ? 2.0 : -0.6;
      const term = proximity * 8.5 + fourFootBonus + frontOfTeeBonus;
      value += s.team === team ? term : -term * 1.05;
    } else if (isInFreeGuardZone(s) && rocksLeftTotal >= 2) {
      // Center guard valuable if team lacks hammer or sits shot rock; corner guard valuable with hammer
      const nearCenter = Math.abs(s.y) < 0.65;
      const sittingShot = house.scoringTeam === team;
      if (s.team === team) {
        if ((!hasHammer || sittingShot) && nearCenter) value += 5.0;
        else if (hasHammer && !nearCenter && Math.abs(s.y) < 1.65) value += 3.6;
        else value += 1.6;
      } else {
        if (nearCenter && hasHammer) value -= 3.2;
      }
    }
  }

  // 3. Shield bonus: own stone in the house directly behind a guard (hard for opponent to hit!)
  if (rocksLeftTotal >= 1) {
    const guards = stones.filter((s) => s.active && isInFreeGuardZone(s));
    for (const m of house.measurements) {
      if (m.team !== team) continue;
      const shielded = guards.some((g) => Math.abs(g.y - m.y) < SHEET.STONE_R * 2.1 && g.x < m.x - 0.8);
      if (shielded) value += 4.5;
    }
  }

  return value;
}

/** Generate tactical candidate plays tailored to the current stones and end phase. */
function generateCandidates(stones, team, match, iceField, iceMuMult = 1.0, iceCurlMult = 1.0) {
  const opp = otherTeam(team);
  const house = evaluateHouse(stones);
  const hasHammer = match.hammer === team;
  const rocksLeft = match.stonesLeft.red + match.stonesLeft.yellow;
  const fgzActive = match.shotsPlayedInEnd < match.fgzStones;
  const candidates = [];

  // A. Draws to the button & top-4-foot (both turns so AI curls around guards!)
  const drawTargets = [
    { x: SHEET.TEE_X - 0.12, y: 0.0, label: 'DRAW TO BUTTON' },
    { x: SHEET.TEE_X - 0.42, y: 0.0, label: 'TOP-4 DRAW' },
    { x: SHEET.TEE_X - 0.20, y: -0.46, label: 'BITE 4-FOOT' },
    { x: SHEET.TEE_X - 0.20, y: 0.46, label: 'BITE 4-FOOT' },
  ];
  for (const t of drawTargets) {
    for (const turn of [1, -1]) {
      const sol = solveDrawToPoint(t.x, t.y, turn, iceField, iceMuMult, iceCurlMult);
      candidates.push({
        type: 'draw',
        label: t.label,
        aimAngle: sol.aimAngle,
        weight: sol.weight,
        turn,
        sweepPlan: 0.25,
      });
    }
  }

  // B. Come-around draws behind existing guards
  const guards = stones.filter((s) => s.active && isInFreeGuardZone(s));
  for (const g of guards.slice(0, 2)) {
    const turn = g.y >= 0 ? -1 : 1;
    const sol = solveDrawToPoint(SHEET.TEE_X - 0.25, g.y * 0.72, turn, iceField, iceMuMult, iceCurlMult);
    candidates.push({
      type: 'comearound',
      label: 'COME-AROUND BEHIND GUARD',
      aimAngle: sol.aimAngle,
      weight: sol.weight,
      turn,
      sweepPlan: 0.15,
    });
  }

  // C. Guards (center guard without hammer or protecting shot; corner guard with hammer early)
  if (rocksLeft >= 3) {
    const guardSpots = !hasHammer || house.scoringTeam === team
      ? [
          { x: SHEET.FAR_HOG_X + 1.55, y: 0.0, label: 'CENTER GUARD' },
          { x: SHEET.FAR_HOG_X + 1.75, y: 0.38, label: 'TIGHT GUARD' },
          { x: SHEET.FAR_HOG_X + 1.75, y: -0.38, label: 'TIGHT GUARD' },
        ]
      : [
          { x: SHEET.FAR_HOG_X + 1.65, y: 1.05, label: 'CORNER GUARD' },
          { x: SHEET.FAR_HOG_X + 1.65, y: -1.05, label: 'CORNER GUARD' },
        ];
    for (const g of guardSpots) {
      const turn = g.y >= 0 ? 1 : -1;
      const sol = solveDrawToPoint(g.x, g.y, turn, iceField, iceMuMult, iceCurlMult);
      candidates.push({
        type: 'guard',
        label: g.label,
        aimAngle: sol.aimAngle,
        weight: sol.weight,
        turn,
        sweepPlan: 0.1,
      });
    }
  }

  // D. Takeouts, Hit-and-Rolls, and Freezes against opponent house stones
  const oppHouse = stones
    .filter((s) => s.active && s.team === opp && isInHouse(s))
    .sort((a, b) => distToButton(a) - distToButton(b));

  for (const target of oppHouse.slice(0, 3)) {
    const freezeTurn = target.y >= 0 ? 1 : -1;
    const freezeSol = solveDrawToPoint(target.x - SHEET.STONE_R * 2.02, target.y, freezeTurn, iceField, iceMuMult, iceCurlMult);
    candidates.push({
      type: 'freeze',
      label: 'FREEZE ON SHOT ROCK',
      aimAngle: freezeSol.aimAngle,
      weight: freezeSol.weight,
      turn: freezeTurn,
      sweepPlan: 0.2,
    });

    const hitVariants = [
      { off: 0, w: 0.80, label: 'NOSE TAKEOUT' },
      { off: -0.17, w: 0.82, label: 'HIT & ROLL' },
      { off: 0.17, w: 0.82, label: 'HIT & ROLL' },
      { off: 0, w: 0.90, label: 'HEAVY TAKEOUT' },
    ];
    for (const hv of hitVariants) {
      const turn = target.y >= 0 ? -1 : 1;
      candidates.push({
        type: 'takeout',
        label: hv.label,
        aimAngle: solveHitAngle(target.x, target.y, hv.off, hv.w, turn),
        weight: hv.w,
        turn,
        sweepPlan: 0.35,
      });
    }
  }

  // E. Double takeout targeting pairs of close opponent stones
  if (oppHouse.length >= 2) {
    const a = oppHouse[0];
    const b = oppHouse[1];
    if (Math.hypot(a.x - b.x, a.y - b.y) < 1.55) {
      const front = a.x <= b.x ? a : b;
      const back = front === a ? b : a;
      const sideOffset = Math.sign(front.y - back.y || 1) * 0.19;
      candidates.push({
        type: 'double',
        label: 'DOUBLE TAKEOUT',
        aimAngle: solveHitAngle(front.x, front.y, sideOffset, 0.92, sideOffset >= 0 ? -1 : 1),
        weight: 0.92,
        turn: sideOffset >= 0 ? -1 : 1,
        sweepPlan: 0.45,
      });
    }
  }

  // F. Guard Peel once Free Guard Zone has expired
  if (!fgzActive) {
    const oppGuards = stones.filter((s) => s.active && s.team === opp && isInFreeGuardZone(s));
    for (const g of oppGuards.slice(0, 2)) {
      candidates.push({
        type: 'peel',
        label: 'PEEL GUARD',
        aimAngle: solveHitAngle(g.x, g.y, 0, 0.94, g.y >= 0 ? -1 : 1),
        weight: 0.94,
        turn: g.y >= 0 ? -1 : 1,
        sweepPlan: 0.3,
      });
    }
  }

  return candidates;
}

/**
 * Choose the optimal shot for `team` via deterministic physics rollouts + rival personality + skill jitter.
 */
export function chooseAiShot({
  stones,
  iceField,
  team,
  match,
  iceMuMult = 1.0,
  iceCurlMult = 1.0,
  style = null,
  rng = Math.random,
}) {
  const level = AI_LEVELS[match.aiLevel] ?? AI_LEVELS.provincial;
  const preShot = capturePreShotState(stones, team, match.shotsPlayedInEnd, match.fgzStones);
  const candidates = generateCandidates(stones, team, match, iceField, iceMuMult, iceCurlMult);
  const drawBias = style?.drawBias ?? 1.0;
  const takeoutBias = style?.takeoutBias ?? 1.0;
  const guardBias = style?.guardBias ?? 1.0;

  let best = candidates[0];
  let bestScore = -Infinity;

  for (const cand of candidates) {
    const sim = simulateFullShot({
      stones,
      iceField,
      team,
      stoneId: 9000,
      aimAngle: cand.aimAngle,
      weight: cand.weight,
      turn: cand.turn,
      sweepPlan: cand.sweepPlan,
      iceMuMult,
      iceCurlMult,
    });

    const ruled = enforcePostShotRules(preShot, sim.stones, 9000);
    if (ruled.fgzViolation || ruled.hogViolation) continue;

    let score = scoreBoardPosition(ruled.stones, team, match);

    // Apply rival skip personality tendencies
    if (cand.type === 'draw' || cand.type === 'comearound' || cand.type === 'freeze') {
      score += (drawBias - 1) * 10;
    } else if (cand.type === 'takeout' || cand.type === 'double' || cand.type === 'peel') {
      score += (takeoutBias - 1) * 10;
      if (sim.collisions > 0) score += 1.6;
    } else if (cand.type === 'guard') {
      score += (guardBias - 1) * 10;
    }

    if (stones.filter((s) => s.active).length === 0 && cand.type === 'guard' && match.hammer !== team) {
      score += 3.5;
    }

    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  const gauss = () => ((rng() + rng() + rng()) / 3 - 0.5) * 2;
  const finalAngle = Math.max(
    -PHYSICS.MAX_AIM_ANGLE,
    Math.min(PHYSICS.MAX_AIM_ANGLE, best.aimAngle + gauss() * level.aimJitter),
  );
  const finalWeight = Math.max(0.14, Math.min(0.98, best.weight + gauss() * level.weightJitter));

  return {
    type: best.type,
    label: best.label,
    aimAngle: finalAngle,
    weight: finalWeight,
    turn: best.turn,
    plannedSweep: best.sweepPlan * level.sweepSkill,
    targetX: best.type === 'guard' ? SHEET.FAR_HOG_X + 1.65 : SHEET.TEE_X,
  };
}

/**
 * Compute two distinct tactical recommendations for the human player's Skip Advisor ([Z] and [X]):
 * Plan A: highest-scoring aggressive/positional play; Plan B: distinct alternative archetype (e.g. Draw vs Takeout).
 */
export function computeSkipAdvice({ stones, iceField, team, match, iceMuMult = 1.0, iceCurlMult = 1.0 }) {
  const preShot = capturePreShotState(stones, team, match.shotsPlayedInEnd, match.fgzStones);
  const candidates = generateCandidates(stones, team, match, iceField, iceMuMult, iceCurlMult);
  const evaluated = [];

  for (const cand of candidates) {
    const sim = simulateFullShot({
      stones,
      iceField,
      team,
      stoneId: 9100,
      aimAngle: cand.aimAngle,
      weight: cand.weight,
      turn: cand.turn,
      sweepPlan: cand.sweepPlan,
      iceMuMult,
      iceCurlMult,
    });
    const ruled = enforcePostShotRules(preShot, sim.stones, 9100);
    if (ruled.fgzViolation || ruled.hogViolation) continue;
    const score = scoreBoardPosition(ruled.stones, team, match);
    const house = evaluateHouse(ruled.stones);
    const outcomeText =
      house.scoringTeam === team
        ? `SIT +${house.points}`
        : house.scoringTeam
          ? `LIMIT TO ${house.points}`
          : 'BLANK / GUARD';
    const isHit = cand.type === 'takeout' || cand.type === 'double' || cand.type === 'peel';
    evaluated.push({
      ...cand,
      score,
      outcomeText,
      family: isHit ? 'hit' : cand.type === 'guard' ? 'guard' : 'draw',
      confidence: isHit ? (cand.type === 'double' ? 7 : 8) : cand.type === 'comearound' ? 8 : 9,
    });
  }

  evaluated.sort((a, b) => b.score - a.score);
  const primary = evaluated[0] ?? null;
  const secondary =
    evaluated.find((e) => primary && e.family !== primary.family) ??
    evaluated.find((e) => primary && e.label !== primary.label) ??
    evaluated[1] ??
    null;

  return [primary, secondary].filter(Boolean);
}

/**
 * Real-time AI sweeping controller while the AI's own stone is gliding down the ice.
 */
export function computeAiSweepIntensity(stone, plan, stones) {
  if (!stone || !stone.active || !stone.moving || stone.hitAny || !plan) return 0;
  if (stone.x < SHEET.NEAR_HOG_X || stone.x > SHEET.TEE_X + 0.35) return 0;

  const speed = Math.hypot(stone.vx, stone.vy);
  // If a draw looks light on weight, sweep vigorously to carry it to the house
  const distRemaining = Math.max(0, plan.targetX - stone.x);
  const estStopDist = (speed * speed) / (2 * 0.92);

  if (plan.type === 'takeout' || plan.type === 'double' || plan.type === 'peel') {
    // Sweep to hold straight line toward target
    return stone.x < SHEET.TEE_X - 0.6 ? plan.plannedSweep : 0;
  }

  if (estStopDist < distRemaining - 0.15) {
    return Math.min(1, 0.72 + plan.plannedSweep * 0.28);
  }
  // If curling too far off centerline toward wrong side, hold line with moderate sweep
  if (Math.abs(stone.y) > 0.45 && Math.sign(stone.vy) === Math.sign(stone.y)) {
    return Math.min(0.85, plan.plannedSweep);
  }
  return 0;
}
