// Deterministic screenshot staging (?shot=cover|sweep|takeout|scoring&seed=1) for Alderglen Pavilion.
// Runs genuine stones through the real physics integrator, IceField glaze model, and scoring rules
// so every screenshot is an authentic in-game render with exact scoreboard arithmetic and zero overlap.

import { SHEET, PHYSICS, MATCH_PRESETS } from './config.js';
import { createStone, createDeliveredStone, stepPhysics, predictAimPaths, predictLiveFinish, solveDrawToPoint } from './physics.js';
import { createMatchState, finalizeEnd } from './rules.js';

function simulateStoneToPosition({ stones, iceField, team, id, aimAngle, weight, turn, sweep = 0, sweepMode = 'carry', steps }) {
  const stone = createDeliveredStone({ id, team, aimAngle, weight, turn });
  stones.push(stone);
  if (sweep > 0) iceField.beginStoneTrail(team, id);

  let colEvents = [];
  for (let i = 0; i < steps; i++) {
    const sw = sweep > 0 && stone.x > SHEET.NEAR_HOG_X * 0.85 && !stone.hitAny ? sweep : 0;
    const res = stepPhysics(stones, iceField, {
      dt: PHYSICS.DT,
      shooterId: id,
      sweepIntensity: sw,
      sweepMode,
      recordVisual: true,
    });
    if (res.collisions.length) colEvents.push(...res.collisions);
    if (!res.anyMoving) break;
  }
  return { stone, colEvents };
}

/** Populate game state deterministically for the requested screenshot query (?shot=...). */
export function stageScreenshotScenario(shotName, ctx) {
  const { iceField, renderer } = ctx;
  iceField.resetForEnd();
  renderer.clearEffects();

  const match = createMatchState(MATCH_PRESETS.club, 'ai', 'provincial');

  // 1. COVER: End 3 of 4, RED 3 - 2 YEL (exact: End 1 RED 3, End 2 YEL 2), Red Hammer,
  // dramatic come-around draw with active dual sweepers bending around the guard straight onto the button!
  if (shotName === 'cover') {
    match.end = 3;
    match.hammer = 'red';
    match.currentTurn = 'red';
    match.score = { red: 3, yellow: 2 };
    match.endScores = [
      { end: 1, red: 3, yellow: 0, hammer: 'red', blank: false },
      { end: 2, red: 0, yellow: 2, hammer: 'yellow', blank: false },
    ];
    match.shotsPlayedInEnd = 7;
    match.stonesLeft = { red: 1, yellow: 1 };

    // Persistent swept glaze lane from earlier rock in End 3
    iceField.beginStoneTrail('yellow', 101);
    for (let x = 4.4; x <= 13.6; x += 0.15) {
      const y = 0.84 - Math.pow((x - 4.4) / 9.2, 1.7) * 0.48;
      iceField.applySweep(x, y, 0.99, -0.06, 0.70, 0.026, true, 'carry');
    }
    iceField.endStoneTrail();
    iceField.ageBetweenStones();

    const stones = [
      createStone({ id: 1, team: 'yellow', x: 11.20, y: 0.48, angle: 0.4 }),   // Center-low guard
      createStone({ id: 2, team: 'yellow', x: 14.32, y: 0.44, angle: 1.9 }),   // Yellow shot rock in 4-ft
      createStone({ id: 3, team: 'red', x: 14.84, y: -0.68, angle: -0.7 }),    // Red counter in 4-ft
      createStone({ id: 4, team: 'yellow', x: 13.70, y: -1.12, angle: 2.6 }),  // Yellow top-8 flanker
      createStone({ id: 5, team: 'red', x: 15.26, y: 0.96, angle: 0.9 }),      // Red back-8 backing
      createStone({ id: 6, team: 'red', x: 11.78, y: -1.25, angle: -1.3 }),    // Red corner guard
    ];

    // Calibrated draw: if left unswept stops short (~12.4m top of house, clear of stones);
    // with active Carry sweep glides +2.0m straight onto the Button (~14.5m) to take shot rock!
    const { stone: activeStone } = simulateStoneToPosition({
      stones,
      iceField,
      team: 'red',
      id: 7,
      aimAngle: -0.048,
      weight: 0.345,
      turn: 1,
      sweep: 0.92,
      sweepMode: 'carry',
      steps: 235,
    });

    for (let i = 0; i < 16; i++) {
      renderer.spawnSweepParticles(activeStone.x, activeStone.y, 0.99, 0.04, 'carry', 1);
    }

    const liveFinish = predictLiveFinish(activeStone, stones, iceField, 1.0, 1.0, 0.92, 'carry');

    return {
      phase: 'DELIVER',
      match,
      stones,
      activeStone,
      aim: { aimAngle: -0.048, weight: 0.345, turn: 1 },
      aimPreview: null,
      liveFinish,
      sweepIntensity: 0.92,
      sweepMode: 'carry',
      sweepStamina: 68,
      animTime: 2.4,
      isHumanControlling: true,
      skipCallHeader: 'RED SKIP · COME-AROUND TO BUTTON',
      skipCallDetail: 'Carry Sweep pulls light draw +2.0m straight onto the pin',
      lastEndSummary: null,
    };
  }

  // 2. SWEEP / AIM: End 2 tactical Come-Around behind FGZ-protected center guard!
  // Exact scoreboard: End 1 RED 1 - 0 YEL, Yellow Hammer, FGZ ACTIVE!
  if (shotName === 'sweep') {
    match.end = 2;
    match.hammer = 'yellow';
    match.currentTurn = 'red';
    match.score = { red: 1, yellow: 0 };
    match.endScores = [{ end: 1, red: 1, yellow: 0, hammer: 'red', blank: false }];
    match.shotsPlayedInEnd = 3; // < fgzStones (4) -> Free Guard Zone ACTIVE!
    match.stonesLeft = { red: 4, yellow: 3 };

    // Prior swept glaze lane along bottom side
    iceField.beginStoneTrail('yellow', 201);
    for (let x = 4.2; x <= 13.9; x += 0.16) {
      const y = 0.72 - Math.pow((x - 4.2) / 9.7, 1.55) * 0.42;
      iceField.applySweep(x, y, 0.99, -0.04, 0.80, 0.030, true, 'carry');
    }
    iceField.endStoneTrail();

    const stones = [
      createStone({ id: 1, team: 'red', x: 10.90, y: 0.22, angle: 0.3 }),     // FGZ-protected center guard!
      createStone({ id: 2, team: 'yellow', x: 14.52, y: 0.50, angle: -1.8 }), // Yellow 4-ft
      createStone({ id: 3, team: 'yellow', x: 11.45, y: 1.32, angle: 0.7 }),  // FGZ-protected corner guard
    ];

    // Gorgeous In-Turn Come-Around curving cleanly above the guard and hooking down onto the Button!
    const sol = solveDrawToPoint(14.50, -0.06, 1, iceField);
    const aim = { aimAngle: sol.aimAngle, weight: sol.weight, turn: 1 };
    const aimPreview = predictAimPaths({
      aimAngle: aim.aimAngle,
      weight: aim.weight,
      turn: aim.turn,
      existingStones: stones,
      iceField,
    });

    return {
      phase: 'AIM',
      match,
      stones,
      activeStone: null,
      aim,
      aimPreview,
      liveFinish: null,
      sweepIntensity: 0,
      sweepMode: 'carry',
      sweepStamina: 100,
      animTime: 1.1,
      isHumanControlling: true,
      skipCallHeader: 'RED TO DELIVER · COME-AROUND DRAW',
      skipCallDetail: 'FGZ active · Dotted curve hooks around guard onto the button',
      lastEndSummary: null,
    };
  }

  // 3. TAKEOUT CLASH: Final End 4 (RED 3 - 2 YEL, Red Hammer), heavy Red takeout clears Yellow off the button
  // stepped ~26 ticks post-impact so Yellow is visibly rocketing away while Red sticks for SIT +2 RED!
  if (shotName === 'takeout') {
    match.end = 4;
    match.hammer = 'red';
    match.currentTurn = 'red';
    match.score = { red: 3, yellow: 2 };
    match.endScores = [
      { end: 1, red: 2, yellow: 0, hammer: 'red', blank: false },
      { end: 2, red: 0, yellow: 2, hammer: 'yellow', blank: false },
      { end: 3, red: 1, yellow: 0, hammer: 'red', blank: false },
    ];
    match.shotsPlayedInEnd = 8;
    match.stonesLeft = { red: 1, yellow: 0 };

    const stones = [
      createStone({ id: 1, team: 'yellow', x: 14.32, y: 0.04, angle: 0.5 }),  // Yellow shot rock being blasted out!
      createStone({ id: 2, team: 'red', x: 14.88, y: -0.64, angle: -1.1 }),   // Red 4-ft counter (#2)
      createStone({ id: 3, team: 'yellow', x: 15.18, y: 1.02, angle: 2.1 }),  // Yellow back-8
      createStone({ id: 4, team: 'red', x: 13.70, y: 0.88, angle: 0.3 }),     // Red top-8
      createStone({ id: 5, team: 'yellow', x: 11.35, y: -1.25, angle: 1.4 }), // Yellow corner guard
    ];

    const shooter = createDeliveredStone({ id: 6, team: 'red', aimAngle: -0.022, weight: 0.84, turn: 1 });
    stones.push(shooter);
    iceField.beginStoneTrail('red', 6);

    let postImpactTicks = -1;
    for (let i = 0; i < 420; i++) {
      const sw = !shooter.hitAny && shooter.x > 3.2 && shooter.x < 12.6 ? 0.65 : 0;
      const res = stepPhysics(stones, iceField, {
        dt: PHYSICS.DT,
        shooterId: 6,
        sweepIntensity: sw,
        sweepMode: 'carry',
        recordVisual: true,
      });
      if (res.collisions.length && postImpactTicks < 0) {
        postImpactTicks = 0;
        for (const c of res.collisions) renderer.spawnCollisionEffect(c);
      }
      if (postImpactTicks >= 0) {
        postImpactTicks++;
        renderer.updateEffects(PHYSICS.DT);
        if (postImpactTicks >= 26) break;
      }
    }

    return {
      phase: 'DELIVER',
      match,
      stones,
      activeStone: shooter,
      aim: { aimAngle: -0.022, weight: 0.84, turn: 1 },
      aimPreview: null,
      liveFinish: null,
      sweepIntensity: 0,
      sweepMode: 'carry',
      sweepStamina: 74,
      animTime: 3.2,
      isHumanControlling: true,
      skipCallHeader: 'FINAL END HAMMER · NOSE TAKEOUT!',
      skipCallDetail: 'Yellow blasted off the pin · Red sticks in 4-foot for SIT +2',
      lastEndSummary: null,
    };
  }

  // 4. END SCORING / MATCH COMPLETE: Exact 4-End scorecard (RED 5 - 2 YEL), crisp caliper rings & clean card placement
  match.end = 4;
  match.hammer = 'red';
  match.currentTurn = 'red';
  match.score = { red: 3, yellow: 2 };
  match.endScores = [
    { end: 1, red: 2, yellow: 0, hammer: 'red', blank: false },
    { end: 2, red: 0, yellow: 2, hammer: 'yellow', blank: false },
    { end: 3, red: 1, yellow: 0, hammer: 'red', blank: false },
  ];
  match.shotsPlayedInEnd = 10;
  match.stonesLeft = { red: 0, yellow: 0 };

  iceField.beginStoneTrail('red', 401);
  for (let x = 4.5; x <= 14.2; x += 0.16) {
    const y = -0.66 + Math.pow((x - 4.5) / 9.7, 1.55) * 0.62;
    iceField.applySweep(x, y, 0.99, 0.06, 0.8, 0.03, true, 'carry');
  }
  iceField.endStoneTrail();

  const stones = [
    createStone({ id: 1, team: 'red', x: 14.41, y: -0.14, angle: 0.8 }),     // #1 RED 20 cm (+1)
    createStone({ id: 2, team: 'red', x: 14.92, y: 0.34, angle: -0.5 }),     // #2 RED 50 cm (+2)
    createStone({ id: 3, team: 'yellow', x: 13.94, y: 0.44, angle: 2.2 }),   // #3 YELLOW 75 cm (cutoff)
    createStone({ id: 4, team: 'red', x: 15.38, y: -0.68, angle: 1.4 }),     // #4 RED 107 cm
    createStone({ id: 5, team: 'yellow', x: 14.85, y: -1.16, angle: -2.0 }), // #5 YELLOW 120 cm
    createStone({ id: 6, team: 'yellow', x: 11.20, y: 0.25, angle: 0.2 }),   // Guard
  ];

  const summary = finalizeEnd(match, stones);

  return {
    phase: 'MATCH_OVER',
    match,
    stones,
    activeStone: null,
    aim: { aimAngle: -0.05, weight: 0.50, turn: 1 },
    aimPreview: null,
    liveFinish: null,
    sweepIntensity: 0,
    sweepMode: 'carry',
    sweepStamina: 84,
    animTime: 5.0,
    isHumanControlling: false,
    skipCallHeader: 'MATCH COMPLETE · RED WINS 5–2',
    skipCallDetail: 'Caliper confirmed: Red counts +2 in End 4 to clinch Bonspiel',
    lastEndSummary: summary,
  };
}
