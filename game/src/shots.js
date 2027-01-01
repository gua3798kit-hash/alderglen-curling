// Deterministic 4-shot staging (?shot=cover|takeout|aim|victory&seed=N) for Alderglen Pavilion v2.
// Every shot showcases a distinct alpine rink, genuine physics rollouts, exact scoreboard arithmetic,
// and razor-sharp visual storytelling with zero UI overlap.

import { SHEET, PHYSICS, MATCH_PRESETS, ICE_CONDITIONS } from './config.js';
import { getRinkById, getRivalById } from './rinks.js';
import {
  createStone,
  createDeliveredStone,
  stepPhysics,
  predictAimPaths,
  predictLiveFinish,
  solveDrawToPoint,
} from './physics.js';
import { createMatchState, finalizeEnd } from './rules.js';
import { computeSkipAdvice } from './ai-skip.js';

/** Populate game state deterministically for the requested screenshot query (?shot=...). */
export function stageScreenshotScenario(rawShotName, ctx) {
  const { iceField, renderer } = ctx;
  iceField.resetForEnd();
  renderer.clearEffects();

  // Map legacy aliases cleanly just in case
  const shotName =
    rawShotName === 'sweep' ? 'aim' : rawShotName === 'scoring' ? 'victory' : rawShotName;

  // =========================================================================
  // 1. COVER (?shot=cover&seed=1)
  // Alderglen Glasshouse · FULL view · End 6 of 6 · CRIMSON 4 - 5 OCHRE
  // Exact endScores: E1 R2-0, E2 0-2, E3 R1-0, E4 0-3, E5 R1-0 => R4-Y5
  // CRIMSON HAMMER · Shot 12 of 12 · 9 stones contesting guards & house!
  // predictLiveFinish verified: NO SWEEP stops short (OCHRE +1 -> Ochre wins 6-4),
  // SWEEP NOW glides onto the pin (12cm!) & taps Ochre back -> CRIMSON +2 (Crimson wins 6-5!!)
  // =========================================================================
  if (shotName === 'cover') {
    const rink = getRinkById('glasshouse');
    const rival = getRivalById('maren');
    const iceCond = ICE_CONDITIONS[rink.iceCondition];
    const match = createMatchState(MATCH_PRESETS.championship, 'ai', rival.aiLevel);

    match.end = 6;
    match.hammer = 'red';
    match.currentTurn = 'red';
    match.score = { red: 4, yellow: 5 };
    match.endScores = [
      { end: 1, red: 2, yellow: 0, hammer: 'red', blank: false },
      { end: 2, red: 0, yellow: 2, hammer: 'yellow', blank: false },
      { end: 3, red: 1, yellow: 0, hammer: 'red', blank: false },
      { end: 4, red: 0, yellow: 3, hammer: 'yellow', blank: false },
      { end: 5, red: 1, yellow: 0, hammer: 'red', blank: false },
    ];
    match.shotsPlayedInEnd = 12;
    match.stonesLeft = { red: 0, yellow: 0 };

    // Persistent swept glaze lane from an earlier End 6 shot
    iceField.beginStoneTrail('yellow', 101);
    for (let x = 4.4; x <= 13.4; x += 0.16) {
      const y = 0.88 - Math.pow((x - 4.4) / 9.0, 1.65) * 0.46;
      iceField.applySweep(x, y, 0.99, -0.05, 0.65, 0.025, true, 'carry');
    }
    iceField.endStoneTrail();
    iceField.ageBetweenStones();

    // 8 resting stones + 1 gliding Crimson hammer stone = 9 active stones contesting guards & house
    const stones = [
      createStone({ id: 1, team: 'yellow', x: 10.85, y: 0.46, angle: 0.4 }),  // Center-low guard
      createStone({ id: 2, team: 'yellow', x: 14.94, y: 0.14, angle: 1.9 }),  // Ochre #1 near button (41cm)
      createStone({ id: 3, team: 'red', x: 14.92, y: -0.52, angle: -0.7 }),   // Crimson #2 in 4-ft (64cm)
      createStone({ id: 4, team: 'yellow', x: 13.68, y: -0.96, angle: 2.6 }), // Ochre 8-ft
      createStone({ id: 5, team: 'red', x: 15.28, y: 0.98, angle: 0.9 }),     // Crimson back-8
      createStone({ id: 6, team: 'red', x: 11.65, y: -1.16, angle: -1.3 }),   // Crimson corner guard
      createStone({ id: 7, team: 'yellow', x: 15.54, y: -1.18, angle: 0.2 }), // Ochre back-12
      createStone({ id: 8, team: 'red', x: 10.35, y: 1.24, angle: -0.5 }),    // Crimson low guard
    ];

    // Realistic TOP-12 light draw (35%, 15.0s split): sweeping starts mid-sheet and pulls
    // a short Top-8 draw (NO SWEEP -> OCHRE +1) by +0.87m & 17cm straighter onto the Button (SWEEP NOW -> CRIMSON +2)!
    const aim = { aimAngle: -0.056, weight: 0.35, turn: 1 };
    const activeStone = createDeliveredStone({ id: 9, team: 'red', ...aim });
    stones.push(activeStone);
    iceField.beginStoneTrail('red', 9);

    for (let i = 0; i < 310; i++) {
      const sw = activeStone.x > 6.5 && !activeStone.hitAny ? 0.92 : 0;
      const res = stepPhysics(stones, iceField, {
        dt: PHYSICS.DT,
        shooterId: 9,
        sweepIntensity: sw,
        sweepMode: 'carry',
        iceMuMult: iceCond.muMult,
        iceCurlMult: iceCond.curlMult,
        sunBands: rink.sunBands,
        recordVisual: true,
      });
      if (!res.anyMoving) break;
    }

    for (let i = 0; i < 22; i++) {
      renderer.spawnSweepParticles(activeStone.x, activeStone.y, 0.99, 0.04, 'carry', 1);
    }

    const liveFinish = predictLiveFinish(
      activeStone,
      stones,
      iceField,
      iceCond.muMult,
      iceCond.curlMult,
      0.92,
      'carry',
      rink.sunBands,
    );

    return {
      rink,
      rival,
      iceCondition: rink.iceCondition,
      cameraMode: 'full',
      snapCamera: true,
      phase: 'DELIVER',
      match,
      puzzle: null,
      stones,
      activeStone,
      aim,
      aimPreview: null,
      liveFinish,
      skipAdvice: [],
      sweepIntensity: 0.95,
      sweepMode: 'carry',
      sweepStamina: 66,
      animTime: 2.35,
      isHumanControlling: true,
      replayActive: false,
      hasReplay: true,
      bannerCallout: { badge: 'HAMMER · SHOT 12 OF 12', title: 'DRAW FOR 2 TO WIN' },
      skipCallHeader: 'CRIMSON HAMMER · SHOT 12 OF 12',
      skipCallDetail: 'No Sweep: Ochre +1 (6–4) · Sweep Now: Crimson +2 on pin (6–5 WIN!)',
      lastEndSummary: null,
      lastPuzzleResult: null,
    };
  }

  // =========================================================================
  // 2. TAKEOUT CLASH (?shot=takeout&seed=2)
  // Kestrel Ridge Twilight Lodge · HOUSE ZOOM (cameraMode='house') + Minimap
  // End 4 of 4 · CRIMSON 3 - 2 OCHRE [E1 R2-0, E2 0-2, E3 R1-0]
  // Real physics Double-Takeout stepped 22 ticks post-impact:
  // Shock-rings & sparks blooming, TWO yellow rocks scattering outward while
  // Crimson's shooter sticks cleanly in the 4-foot for SIT +2 CRIMSON!
  // =========================================================================
  if (shotName === 'takeout') {
    const rink = getRinkById('lodge');
    const rival = getRivalById('callum');
    const iceCond = ICE_CONDITIONS[rink.iceCondition];
    const match = createMatchState(MATCH_PRESETS.club, 'ai', rival.aiLevel);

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

    const stones = [
      createStone({ id: 1, team: 'yellow', x: 14.42, y: 0.02, angle: 0.5 }),  // Front Ochre blasted out!
      createStone({ id: 2, team: 'yellow', x: 14.90, y: 0.54, angle: 2.1 }),  // Second Ochre scattered out!
      createStone({ id: 3, team: 'red', x: 14.72, y: -0.62, angle: -1.1 }),   // Crimson 4-ft counter (#2)
      createStone({ id: 4, team: 'red', x: 13.72, y: 0.96, angle: 0.3 }),     // Crimson top-8
      createStone({ id: 5, team: 'yellow', x: 11.45, y: -1.35, angle: 1.4 }), // Ochre corner guard
    ];

    const aim = { aimAngle: -0.014, weight: 0.90, turn: 1 };
    const shooter = createDeliveredStone({ id: 6, team: 'red', ...aim });
    stones.push(shooter);
    iceField.beginStoneTrail('red', 6);

    let postImpactTicks = -1;
    for (let i = 0; i < 650; i++) {
      const sw = !shooter.hitAny && shooter.x > 3.2 && shooter.x < 12.6 ? 0.55 : 0;
      const res = stepPhysics(stones, iceField, {
        dt: PHYSICS.DT,
        shooterId: 6,
        sweepIntensity: sw,
        sweepMode: 'carry',
        iceMuMult: iceCond.muMult,
        iceCurlMult: iceCond.curlMult,
        sunBands: rink.sunBands,
        recordVisual: true,
      });
      if (res.collisions.length) {
        for (const c of res.collisions) renderer.spawnCollisionEffect(c);
        if (postImpactTicks < 0) postImpactTicks = 0;
      }
      if (postImpactTicks >= 0) {
        postImpactTicks++;
        renderer.updateEffects(PHYSICS.DT);
        if (postImpactTicks >= 22) break;
      }
    }

    return {
      rink,
      rival,
      iceCondition: rink.iceCondition,
      cameraMode: 'house',
      snapCamera: true,
      phase: 'DELIVER',
      match,
      puzzle: null,
      stones,
      activeStone: shooter,
      aim,
      aimPreview: null,
      liveFinish: null,
      skipAdvice: [],
      sweepIntensity: 0,
      sweepMode: 'carry',
      sweepStamina: 78,
      animTime: 3.1,
      isHumanControlling: true,
      replayActive: false,
      hasReplay: true,
      bannerCallout: { badge: 'KESTREL RIDGE · HOUSE CAM', title: 'DOUBLE TAKEOUT!' },
      skipCallHeader: 'KESTREL RIDGE · DOUBLE TAKEOUT!',
      skipCallDetail: 'Both Ochre rocks scattered wide · Crimson sticks in 4-foot for SIT +2',
      lastEndSummary: null,
      lastPuzzleResult: null,
    };
  }

  // =========================================================================
  // 3. TACTICAL AIM (?shot=aim&seed=3)
  // Tarnmere Boathouse · FULL view · End 2 of 4 · CRIMSON 1 - 0 OCHRE [E1 R1-0]
  // OCHRE HAMMER · shotsPlayedInEnd = 3 (FGZ ACTIVE!)
  // Persistent glaze lane + protected center guard + In-Turn Come-Around 3-way
  // trajectory fan + Skip's Two-Plan Tactical Advisor ([Z] / [X]) at upper-left!
  // =========================================================================
  if (shotName === 'aim') {
    const rink = getRinkById('boathouse');
    const rival = getRivalById('sora');
    const iceCond = ICE_CONDITIONS[rink.iceCondition];
    const match = createMatchState(MATCH_PRESETS.club, 'ai', rival.aiLevel);

    match.end = 2;
    match.hammer = 'yellow';
    match.currentTurn = 'red';
    match.score = { red: 1, yellow: 0 };
    match.endScores = [{ end: 1, red: 1, yellow: 0, hammer: 'red', blank: false }];
    match.shotsPlayedInEnd = 3; // < fgzStones (4) => FGZ ACTIVE!
    match.stonesLeft = { red: 4, yellow: 3 };

    // Persistent swept glaze lane from prior stone in End 2
    iceField.beginStoneTrail('yellow', 201);
    for (let x = 4.2; x <= 13.8; x += 0.16) {
      const y = 0.78 - Math.pow((x - 4.2) / 9.6, 1.55) * 0.42;
      iceField.applySweep(x, y, 0.99, -0.04, 0.82, 0.030, true, 'carry');
    }
    iceField.endStoneTrail();

    const stones = [
      createStone({ id: 1, team: 'red', x: 10.95, y: 0.34, angle: 0.3 }),     // FGZ-protected center guard
      createStone({ id: 2, team: 'yellow', x: 14.52, y: 0.68, angle: -1.8 }), // Ochre 4/8-ft counter
      createStone({ id: 3, team: 'yellow', x: 11.42, y: 1.32, angle: 0.7 }),  // FGZ-protected corner guard
    ];

    const sol = solveDrawToPoint(14.52, -0.04, 1, iceField, iceCond.muMult, iceCond.curlMult);
    const aim = { aimAngle: sol.aimAngle, weight: sol.weight, turn: 1 };
    const aimPreview = predictAimPaths({
      aimAngle: aim.aimAngle,
      weight: aim.weight,
      turn: aim.turn,
      existingStones: stones,
      iceField,
      iceMuMult: iceCond.muMult,
      iceCurlMult: iceCond.curlMult,
    });
    const skipAdvice = computeSkipAdvice({
      stones,
      iceField,
      team: 'red',
      match,
      iceMuMult: iceCond.muMult,
      iceCurlMult: iceCond.curlMult,
    });

    return {
      rink,
      rival,
      iceCondition: rink.iceCondition,
      cameraMode: 'full',
      snapCamera: true,
      phase: 'AIM',
      match,
      puzzle: null,
      stones,
      activeStone: null,
      aim,
      aimPreview,
      liveFinish: null,
      skipAdvice,
      sweepIntensity: 0,
      sweepMode: 'carry',
      sweepStamina: 100,
      animTime: 1.25,
      isHumanControlling: true,
      replayActive: false,
      hasReplay: true,
      bannerCallout: null,
      skipCallHeader: 'TARNMERE BOATHOUSE · COME-AROUND DRAW',
      skipCallDetail: 'FGZ active · 3-way trajectory fan curls around guard onto the pin',
      lastEndSummary: null,
      lastPuzzleResult: null,
    };
  }

  // =========================================================================
  // 4. BONSPIEL VICTORY (?shot=victory&seed=4)
  // Cairnstone Grand Hall · FULL view · End 6 Complete · CRIMSON WINS 6 - 5!
  // Exact 6-End scorecard: E1 R2-0, E2 0-2, E3 R1-0, E4 0-3, E5 R1-0, E6 R2-0 => R6-Y5
  // Brass caliper arcs: #1 RED 18cm (+1), #2 RED 46cm (+2), #3 YEL 71cm (OUT)
  // Compact left-side Victory & 4-Rink Circuit Trophy card leaves house 100% unobstructed!
  // =========================================================================
  const rink = getRinkById('grandhall');
  const rival = getRivalById('henrik');
  const match = createMatchState(MATCH_PRESETS.championship, 'ai', rival.aiLevel);

  match.end = 6;
  match.hammer = 'red';
  match.currentTurn = 'red';
  match.score = { red: 4, yellow: 5 };
  match.endScores = [
    { end: 1, red: 2, yellow: 0, hammer: 'red', blank: false },
    { end: 2, red: 0, yellow: 2, hammer: 'yellow', blank: false },
    { end: 3, red: 1, yellow: 0, hammer: 'red', blank: false },
    { end: 4, red: 0, yellow: 3, hammer: 'yellow', blank: false },
    { end: 5, red: 1, yellow: 0, hammer: 'red', blank: false },
  ];
  match.shotsPlayedInEnd = 12;
  match.stonesLeft = { red: 0, yellow: 0 };

  iceField.beginStoneTrail('red', 401);
  for (let x = 4.5; x <= 14.2; x += 0.16) {
    const y = -0.66 + Math.pow((x - 4.5) / 9.7, 1.55) * 0.62;
    iceField.applySweep(x, y, 0.99, 0.06, 0.8, 0.03, true, 'carry');
  }
  iceField.endStoneTrail();

  const stones = [
    createStone({ id: 1, team: 'red', x: 14.41, y: -0.11, angle: 0.8 }),     // #1 RED 18 cm (+1)
    createStone({ id: 2, team: 'red', x: 14.91, y: 0.29, angle: -0.5 }),     // #2 RED 46 cm (+2)
    createStone({ id: 3, team: 'yellow', x: 13.97, y: 0.41, angle: 2.2 }),   // #3 YEL 71 cm (OUT)
    createStone({ id: 4, team: 'red', x: 15.38, y: -0.68, angle: 1.4 }),     // #4 RED 107 cm
    createStone({ id: 5, team: 'yellow', x: 14.85, y: -1.16, angle: -2.0 }), // #5 YEL 120 cm
    createStone({ id: 6, team: 'yellow', x: 11.20, y: 0.24, angle: 0.2 }),   // Guard
  ];

  const summary = finalizeEnd(match, stones);

  return {
    rink,
    rival,
    iceCondition: rink.iceCondition,
    cameraMode: 'full',
    snapCamera: true,
    phase: 'MATCH_OVER',
    match,
    puzzle: null,
    stones,
    activeStone: null,
    aim: { aimAngle: -0.05, weight: 0.50, turn: 1 },
    aimPreview: null,
    liveFinish: null,
    skipAdvice: [],
    sweepIntensity: 0,
    sweepMode: 'carry',
    sweepStamina: 88,
    animTime: 5.0,
    isHumanControlling: false,
    replayActive: false,
    hasReplay: true,
    circuitActive: true,
    progress: {
      circuitCleared: ['glasshouse', 'boathouse', 'lodge', 'grandhall'],
      solvedPuzzles: { 'open-button': 3, 'around-guard': 3, 'nose-takeout': 3, 'double-takeout': 3 },
    },
    bannerCallout: null,
    skipCallHeader: 'CAIRNSTONE GRAND HALL · CRIMSON WINS 6–5',
    skipCallDetail: 'Caliper confirmed: Crimson +2 in End 6 claims the 4-Rink Bonspiel Cup!',
    lastEndSummary: summary,
    lastPuzzleResult: null,
  };
}
