// Sheet geometry, granite physics constants, match rules, and visual tokens for Alderglen Rink.

export const SHEET = {
  // World coordinates in meters: +X runs Hack -> House (left to right), +Y runs top -> bottom.
  X_MIN: -0.75,
  X_MAX: 17.65,
  HALF_WIDTH: 2.95,
  HACK_X: 0.45,
  RELEASE_X: 0.85,
  NEAR_HOG_X: 3.15,
  FAR_HOG_X: 9.45,
  TEE_X: 14.55,
  TEE_Y: 0.0,
  BACK_LINE_X: 16.70,

  // Concentric house radii (proportioned for top-down clarity on 1280x720)
  R_12: 2.15,
  R_8: 1.44,
  R_4: 0.74,
  R_BUTTON: 0.23,

  // Granite stone dimensions
  STONE_R: 0.255,
  STONE_MASS: 19.96, // kg (official granite weight)
};

export const PHYSICS = {
  DT: 1 / 120,
  GRAVITY: 9.81,

  // Stribeck-inspired pebbled ice friction (slightly grippier at low speeds)
  MU_BASE: 0.088,
  MU_LOW_SPEED_BOOST: 0.26,
  MU_LOW_SPEED_SCALE: 0.95,

  // Active broom sweeping & persistent melted glaze modifiers
  ACTIVE_SWEEP_DRAG_MULT: 0.74,
  ACTIVE_SWEEP_CURL_MULT: 0.42,
  CARVE_SWEEP_DRAG_MULT: 0.91,
  CARVE_SWEEP_CURL_MULT: 1.44,
  GLAZE_MAX_DRAG_REDUCTION: 0.16,
  GLAZE_MAX_CURL_REDUCTION: 0.48,

  // Spin-coupled asymmetric curl (clockwise +1 curls toward +Y; counter-clockwise -1 curls toward -Y)
  BASE_SPIN_RAD: 2.35,
  CURL_COEFF: 0.142,
  CURL_SPEED_FLOOR: 0.45,
  CURL_SPEED_DAMP: 0.44,
  SPIN_DECAY: 0.052,

  // Granite-on-granite rigid-body impact
  RESTITUTION: 0.88,
  TANGENTIAL_FRICTION: 0.085,
  STOP_SPEED: 0.022,

  // Weight [0..1] -> release speed (m/s)
  MIN_SPEED: 3.62,
  MAX_SPEED: 8.85,
  MAX_AIM_ANGLE: 0.24, // radians (~13.8 degrees)
};

export const WEIGHT_ZONES = [
  { id: 'guard', label: 'GUARD', weight: 0.22, color: '#6b94ad' },
  { id: 'front', label: 'TOP 12', weight: 0.37, color: '#4d87b8' },
  { id: 'button', label: 'BUTTON', weight: 0.50, color: '#c48f29' },
  { id: 'back', label: 'BACK 8', weight: 0.62, color: '#c46a34' },
  { id: 'takeout', label: 'TAKEOUT', weight: 0.80, color: '#b93c35' },
  { id: 'peel', label: 'PEEL', weight: 0.96, color: '#8f2424' },
];

export const MATCH_PRESETS = {
  club: {
    id: 'club',
    name: 'Club Match',
    subtitle: '4 Ends · 5 Stones',
    ends: 4,
    stonesPerTeam: 5,
    fgzStones: 4,
  },
  blitz: {
    id: 'blitz',
    name: 'Quick Blitz',
    subtitle: '2 Ends · 4 Stones',
    ends: 2,
    stonesPerTeam: 4,
    fgzStones: 2,
  },
  championship: {
    id: 'championship',
    name: 'Bonspiel',
    subtitle: '6 Ends · 6 Stones',
    ends: 6,
    stonesPerTeam: 6,
    fgzStones: 4,
  },
};

export const ICE_CONDITIONS = {
  club: { id: 'club', name: 'Club Pebble', muMult: 1.0, curlMult: 1.0, desc: 'Balanced speed & classic late hook' },
  fast: { id: 'fast', name: 'Keen Glacial', muMult: 0.92, curlMult: 0.92, desc: 'Quick, crisp championship ice' },
  swingy: { id: 'swingy', name: 'Heavy Curl', muMult: 1.05, curlMult: 1.24, desc: 'Deep pebble with big sweeping bend' },
};

export const AI_LEVELS = {
  club: { id: 'club', name: 'Club Skip', aimJitter: 0.0085, weightJitter: 0.022, sweepSkill: 0.55 },
  provincial: { id: 'provincial', name: 'Provincial', aimJitter: 0.0042, weightJitter: 0.011, sweepSkill: 0.82 },
  championship: { id: 'championship', name: 'Grand Slam', aimJitter: 0.0018, weightJitter: 0.0055, sweepSkill: 0.96 },
};

export const TEAMS = {
  red: {
    id: 'red',
    name: 'RED',
    club: 'Alderglen Crimson',
    primary: '#c92d34',
    bright: '#ef4d52',
    dark: '#7e1419',
    rim: '#f5b7b9',
    text: '#ffeaea',
  },
  yellow: {
    id: 'yellow',
    name: 'YELLOW',
    club: 'Highland Ochre',
    primary: '#e0a619',
    bright: '#ffd147',
    dark: '#8c6106',
    rim: '#fff0bd',
    text: '#fff9df',
  },
};

export const SWEEP_TUNING = {
  MAX_STAMINA: 100,
  DRAIN_PER_SEC: 28,
  RECOVER_PER_SEC: 22,
  PULSE_BONUS: 0.25,
};

// Fixed internal canvas layout at 1280x720 for ultra-crisp rendering and deterministic framing
export const LAYOUT = {
  WIDTH: 1280,
  HEIGHT: 720,
  TOP_BAR_H: 82,
  BOTTOM_BAR_H: 112,
  MARGIN: 14,
  // Main top-down full-sheet rink box
  SHEET_PANEL: { x: 14, y: 92, w: 874, h: 504 },
  // Synchronized live House Zoom Loupe on the right
  LOUPE_PANEL: { x: 902, y: 92, w: 364, h: 368 },
  // Tactical telemetry & call card below the House Loupe
  TELEMETRY_PANEL: { x: 902, y: 470, w: 364, h: 126 },
};

export const PALETTE = {
  hallBg: '#1c2329',
  cedarDark: '#3f291b',
  cedarMid: '#5c3c26',
  cedarLight: '#7b5336',
  brass: '#d4a84f',
  brassLight: '#f1d285',
  slateDark: '#161f26',
  slateMid: '#212f39',
  iceBase: '#e8f4fb',
  iceEdge: '#cee5f3',
  ringRed: '#cc3139',
  ringBlue: '#2159a6',
  ringWhite: '#f6fbff',
  lineInk: 'rgba(28, 56, 84, 0.55)',
  hogInk: 'rgba(182, 42, 49, 0.72)',
};
