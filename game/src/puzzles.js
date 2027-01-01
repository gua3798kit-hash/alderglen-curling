// 8 Handcrafted "Last-Stone Hammer" Tactical Curling Challenges for Alderglen Pavilion.
// Each puzzle drops you directly into an iconic decisive last rock with a clear goal and instant [R] retry.

import { createStone } from './physics.js';

export const PUZZLES = [
  {
    id: 'open-button',
    num: 1,
    title: 'Draw for the Win',
    rinkId: 'glasshouse',
    goalPoints: 1,
    summary: 'Last stone of End 6. Draw inside Yellow’s 4-foot rock to score 1 and clinch.',
    tip: 'Use [3] BUTTON weight or click right on the pin; sweep Carry [SPACE] if light.',
    defaultAim: { aimAngle: -0.068, weight: 0.49, turn: 1 },
    stones: [
      { id: 1, team: 'yellow', x: 14.48, y: 0.62, angle: 1.4 },
      { id: 2, team: 'yellow', x: 15.10, y: -0.95, angle: -0.8 },
      { id: 3, team: 'red', x: 15.35, y: 0.85, angle: 0.5 },
    ],
  },
  {
    id: 'around-guard',
    num: 2,
    title: 'Come-Around the Guard',
    rinkId: 'glasshouse',
    goalPoints: 2,
    summary: 'Curl cleanly around the center guard and park inside Yellow’s 8-foot to count 2.',
    tip: 'Aim above the center guard with In-Turn (↻) and let natural curl hook onto the button.',
    defaultAim: { aimAngle: -0.088, weight: 0.50, turn: 1 },
    stones: [
      { id: 1, team: 'red', x: 11.15, y: 0.08, angle: 0.3 },
      { id: 2, team: 'red', x: 14.72, y: -0.52, angle: -1.1 },
      { id: 3, team: 'yellow', x: 14.20, y: 0.78, angle: 2.0 },
      { id: 4, team: 'yellow', x: 15.25, y: -0.98, angle: 0.9 },
    ],
  },
  {
    id: 'nose-takeout',
    num: 3,
    title: 'Hammer Nose Takeout',
    rinkId: 'grandhall',
    goalPoints: 2,
    summary: 'Yellow sits shot rock on the button. Blast it off the sheet and stick for 2!',
    tip: 'Select [4] TAKEOUT, click straight on Yellow #1, and sweep straight to hold the nose.',
    defaultAim: { aimAngle: -0.022, weight: 0.82, turn: 1 },
    stones: [
      { id: 1, team: 'yellow', x: 14.52, y: 0.04, angle: 0.6 },
      { id: 2, team: 'red', x: 14.95, y: -0.68, angle: -1.3 },
      { id: 3, team: 'yellow', x: 15.48, y: 1.05, angle: 1.8 },
    ],
  },
  {
    id: 'double-takeout',
    num: 4,
    title: 'The Grand Double',
    rinkId: 'lodge',
    goalPoints: 2,
    summary: 'Yellow sits 2 right in the 4-foot. Clip the front rock thin to clear BOTH and count 2!',
    tip: 'Use [5] PEEL weight aimed slightly to the outer edge of the front Yellow stone.',
    defaultAim: { aimAngle: -0.025, weight: 0.91, turn: 1 },
    stones: [
      { id: 1, team: 'yellow', x: 14.12, y: -0.22, angle: 0.2 },
      { id: 2, team: 'yellow', x: 14.68, y: 0.26, angle: 2.4 },
      { id: 3, team: 'red', x: 15.10, y: -0.82, angle: -0.5 },
      { id: 4, team: 'red', x: 13.78, y: 1.02, angle: 1.1 },
    ],
  },
  {
    id: 'narrow-port',
    num: 5,
    title: 'Thread the Narrow Port',
    rinkId: 'boathouse',
    goalPoints: 1,
    summary: 'Two twin guards narrow the lane. Hold a straight swept line right through the gap to the pin!',
    tip: 'Deliver slightly light and hold Carry Sweep [SPACE] to keep the stone straight past both guards.',
    defaultAim: { aimAngle: -0.036, weight: 0.43, turn: 1 },
    stones: [
      { id: 1, team: 'yellow', x: 11.20, y: -0.78, angle: 0.8 },
      { id: 2, team: 'yellow', x: 11.20, y: 0.78, angle: -0.9 },
      { id: 3, team: 'yellow', x: 14.65, y: 0.66, angle: 1.7 },
    ],
  },
  {
    id: 'carve-freeze',
    num: 6,
    title: 'Carve Freeze Behind Cover',
    rinkId: 'lodge',
    goalPoints: 1,
    summary: 'Deep curl ice! Use Carve Sweep [SHIFT] to hook sharp behind the guard and freeze in front of Yellow.',
    tip: 'Start wider than usual on Heavy Curl ice, then hold [SHIFT] past the hog line to sharpen the hook.',
    defaultAim: { aimAngle: -0.105, weight: 0.49, turn: 1 },
    stones: [
      { id: 1, team: 'yellow', x: 11.40, y: -0.18, angle: 1.1 },
      { id: 2, team: 'yellow', x: 14.78, y: 0.08, angle: -1.4 },
      { id: 3, team: 'yellow', x: 14.15, y: -1.10, angle: 0.4 },
    ],
  },
  {
    id: 'raise-takeout',
    num: 7,
    title: 'Promote Your Guard',
    rinkId: 'boathouse',
    goalPoints: 2,
    summary: 'Bump your own Red front guard directly into the button to outcount Yellow for 2!',
    tip: 'Throw moderate Hack/Back weight (~66%) straight into the nose of your own Red guard.',
    defaultAim: { aimAngle: -0.015, weight: 0.66, turn: 1 },
    stones: [
      { id: 1, team: 'red', x: 11.85, y: 0.02, angle: 0.1 },
      { id: 2, team: 'red', x: 14.88, y: 0.64, angle: -0.6 },
      { id: 3, team: 'yellow', x: 14.55, y: -0.58, angle: 2.2 },
    ],
  },
  {
    id: 'championship-three',
    num: 8,
    title: 'Bonspiel Final: Draw for 3',
    rinkId: 'grandhall',
    goalPoints: 3,
    summary: 'Down 2 on the final stone! Slip past the guard and beat Yellow’s 8-foot stone to score 3 and win!',
    tip: 'Red already sits 2 inside 75cm — draw cleanly onto the 4-foot without bumping your own counters!',
    defaultAim: { aimAngle: 0.072, weight: 0.48, turn: -1 },
    stones: [
      { id: 1, team: 'yellow', x: 11.35, y: -0.25, angle: 0.7 },
      { id: 2, team: 'red', x: 14.42, y: -0.58, angle: 1.5 },
      { id: 3, team: 'red', x: 15.04, y: 0.42, angle: -0.8 },
      { id: 4, team: 'yellow', x: 13.78, y: 0.62, angle: 2.5 },
      { id: 5, team: 'yellow', x: 15.32, y: -0.88, angle: -1.9 },
    ],
  },
];

export function instantiatePuzzleStones(puzzle) {
  return puzzle.stones.map((s) => createStone({ ...s, active: true }));
}
