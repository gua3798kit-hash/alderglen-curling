// Official curling rules engine: house measurement, scoring, Free Guard Zone (FGZ),
// hog-line enforcement, hammer transitions, blank ends, and extra-end tiebreakers.

import { SHEET } from './config.js';
import { cloneStones } from './physics.js';

export function otherTeam(team) {
  return team === 'red' ? 'yellow' : 'red';
}

export function distToButton(stone) {
  return Math.hypot(stone.x - SHEET.TEE_X, stone.y - SHEET.TEE_Y);
}

/** Whether a stone touches or sits inside the 12-foot house ring. */
export function isInHouse(stone) {
  if (!stone.active) return false;
  return distToButton(stone) <= SHEET.R_12 + SHEET.STONE_R;
}

/**
 * Official Free Guard Zone (FGZ):
 * Between the far hog line and the tee line, excluding stones in the house.
 */
export function isInFreeGuardZone(stone) {
  if (!stone.active) return false;
  if (isInHouse(stone)) return false;
  const pastHog = stone.x - SHEET.STONE_R >= SHEET.FAR_HOG_X;
  const beforeTee = stone.x < SHEET.TEE_X;
  return pastHog && beforeTee;
}

/**
 * Compute exact house standings, radial caliper measurements (in meters and cm),
 * counting stone IDs, and live score for the current board.
 */
export function evaluateHouse(stones) {
  const houseStones = [];
  for (const s of stones) {
    if (!s.active) continue;
    const dist = distToButton(s);
    if (dist <= SHEET.R_12 + SHEET.STONE_R) {
      houseStones.push({
        id: s.id,
        team: s.team,
        x: s.x,
        y: s.y,
        dist,
        // Effective edge distance from button center (0 = covering the pin!)
        pinDist: Math.max(0, dist - SHEET.STONE_R),
        cm: Math.round(dist * 100),
      });
    }
  }

  houseStones.sort((a, b) => a.dist - b.dist);

  if (houseStones.length === 0) {
    return {
      scoringTeam: null,
      points: 0,
      countingIds: [],
      measurements: [],
      shotRock: null,
      closestRed: Infinity,
      closestYellow: Infinity,
    };
  }

  const shotRock = houseStones[0];
  const scoringTeam = shotRock.team;
  const opp = otherTeam(scoringTeam);
  const firstOpp = houseStones.find((m) => m.team === opp);
  const cutoffDist = firstOpp ? firstOpp.dist : Infinity;

  const counting = houseStones.filter((m) => m.team === scoringTeam && m.dist < cutoffDist);
  const closestRed = houseStones.find((m) => m.team === 'red')?.dist ?? Infinity;
  const closestYellow = houseStones.find((m) => m.team === 'yellow')?.dist ?? Infinity;

  return {
    scoringTeam,
    points: counting.length,
    countingIds: counting.map((m) => m.id),
    measurements: houseStones,
    shotRock,
    closestRed,
    closestYellow,
    firstOppDist: firstOpp ? firstOpp.dist : null,
  };
}

/** Snapshot active stones and protected FGZ stone IDs immediately prior to delivery. */
export function capturePreShotState(stones, shooterTeam, shotsPlayedInEnd, fgzStones) {
  const fgzActive = shotsPlayedInEnd < fgzStones;
  const protectedIds = new Set();
  if (fgzActive) {
    for (const s of stones) {
      if (s.active && s.team !== shooterTeam && isInFreeGuardZone(s)) {
        protectedIds.add(s.id);
      }
    }
  }
  return {
    fgzActive,
    protectedIds,
    snapshot: cloneStones(stones),
  };
}

/**
 * Enforce post-shot curling rules once all stones come to rest:
 * 1. Hog-line violation: delivered stone stopped short of far hog without hitting another stone.
 * 2. Free Guard Zone violation: an opponent's protected FGZ stone was knocked out of play.
 * Returns { stones, notice, fgzViolation, hogViolation }.
 */
export function enforcePostShotRules(preShot, postStones, shooterId) {
  const shooter = postStones.find((s) => s.id === shooterId);
  let hogViolation = false;
  let fgzViolation = false;
  let notice = null;

  // 1. Hog-line check
  if (shooter && shooter.active && !shooter.crossedHog && !shooter.hitAny) {
    shooter.active = false;
    shooter.outReason = 'hogline';
    hogViolation = true;
    notice = 'HOG LINE VIOLATION · STONE REMOVED';
  }

  // 2. Free Guard Zone check: protected opponent guard cannot be knocked out of play
  if (preShot && preShot.fgzActive && preShot.protectedIds.size > 0) {
    for (const pid of preShot.protectedIds) {
      const after = postStones.find((s) => s.id === pid);
      if (!after || !after.active) {
        fgzViolation = true;
        break;
      }
    }
  }

  if (fgzViolation) {
    // Official WCF rule: remove shooter stone and restore all pre-shot stones to their exact resting spots
    const restored = cloneStones(preShot.snapshot);
    notice = 'FREE GUARD ZONE VIOLATION · GUARD RESTORED';
    return {
      stones: restored,
      notice,
      fgzViolation: true,
      hogViolation: false,
    };
  }

  return {
    stones: postStones,
    notice,
    fgzViolation: false,
    hogViolation,
  };
}

/**
 * Create a clean match state tracking end-by-end scores, hammer ownership,
 * remaining rocks, and extra-end tiebreakers.
 */
export function createMatchState(preset, mode = 'ai', aiLevel = 'provincial') {
  const hammerTeam = 'red'; // Player starts with Hammer in End 1 (last-stone advantage)
  return {
    presetId: preset.id,
    presetName: preset.name,
    totalEnds: preset.ends,
    stonesPerTeam: preset.stonesPerTeam,
    fgzStones: preset.fgzStones,
    mode, // 'ai' | 'pvp'
    aiLevel,

    end: 1,
    isExtraEnd: false,
    hammer: hammerTeam,
    currentTurn: otherTeam(hammerTeam), // Non-hammer throws first rock of each end
    shotsPlayedInEnd: 0,
    stonesLeft: {
      red: preset.stonesPerTeam,
      yellow: preset.stonesPerTeam,
    },
    score: {
      red: 0,
      yellow: 0,
    },
    endScores: [], // [{ end, red, yellow, hammer, blank }]
    winner: null,
    nextStoneId: 1,
  };
}

/**
 * Finalize an end after all stones have been played, update scores & hammer,
 * and determine whether the match continues, enters an Extra End, or finishes.
 */
export function finalizeEnd(match, stones) {
  const house = evaluateHouse(stones);
  const redPts = house.scoringTeam === 'red' ? house.points : 0;
  const yellowPts = house.scoringTeam === 'yellow' ? house.points : 0;
  const blank = redPts === 0 && yellowPts === 0;

  match.score.red += redPts;
  match.score.yellow += yellowPts;

  const endRecord = {
    end: match.end,
    red: redPts,
    yellow: yellowPts,
    hammer: match.hammer,
    blank,
    scoringTeam: house.scoringTeam,
    points: house.points,
    measurements: house.measurements,
    countingIds: house.countingIds,
  };
  match.endScores.push(endRecord);

  // Official Hammer Rule: team that scores surrenders hammer; on a blank end hammer stays
  const nextHammer = blank ? match.hammer : otherTeam(house.scoringTeam);

  const regulationDone = match.end >= match.totalEnds;
  let matchOver = false;
  let nextIsExtra = false;

  if (regulationDone) {
    if (match.score.red !== match.score.yellow) {
      matchOver = true;
      match.winner = match.score.red > match.score.yellow ? 'red' : 'yellow';
    } else {
      // Tied after regulation -> Sudden-death Extra End!
      nextIsExtra = true;
    }
  }

  return {
    endRecord,
    matchOver,
    nextHammer,
    nextIsExtra,
  };
}

export function advanceToNextEnd(match, nextHammer, isExtra = false) {
  match.end += 1;
  match.isExtraEnd = isExtra;
  match.hammer = nextHammer;
  match.currentTurn = otherTeam(nextHammer);
  match.shotsPlayedInEnd = 0;
  match.stonesLeft.red = match.stonesPerTeam;
  match.stonesLeft.yellow = match.stonesPerTeam;
}
