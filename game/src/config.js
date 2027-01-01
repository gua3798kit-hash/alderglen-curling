// Sheet geometry, granite physics constants, match presets, and full-width 1280x720 layout for Alderglen Pavilion v2.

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

  // Concentric house radii proportioned for commanding top-down clarity at both 1280x720 and contact-sheet scale
  R_12: 2.22,
  R_8: 1.48,
  R_4: 0.76,
  R_BUTTON: 0.24,

  // Granite stone dimensions (substantial visual presence while fitting 8+ contested stones in the house)
  STONE_R: 0.268,
  STONE_MASS: 19.96,
};

export const PHYSICS = {
  DT: 1 / 120,
  GRAVITY: 9.81,

  // Stribeck-inspired pebbled ice friction (hydrodynamic melt glide at speed, stronger pebble grab near stop)
  MU_BASE: 0.088,
  MU_LOW_SPEED_BOOST: 0.26,
  MU_LOW_SPEED_SCALE: 0.95,

  // Directional sweeping: Carry Line (extend glide & straighten) vs Carve Curl (sharpen late-break hook)
  ACTIVE_SWEEP_DRAG_MULT: 0.73,
  ACTIVE_SWEEP_CURL_MULT: 0.40,
  CARVE_SWEEP_DRAG_MULT: 0.90,
  CARVE_SWEEP_CURL_MULT: 1.48,

  // Persistent end-long melted glaze lanes
  GLAZE_MAX_DRAG_REDUCTION: 0.17,
  GLAZE_MAX_CURL_REDUCTION: 0.50,

  // Spin-coupled asymmetric curl (+1 In-Turn CW curls toward +Y; -1 Out-Turn CCW curls toward -Y)
  BASE_SPIN_RAD: 2.38,
  CURL_COEFF: 0.146,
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
  MAX_AIM_ANGLE: 0.24,
};

export const WEIGHT_ZONES = [
  { id: 'guard', label: 'GUARD', weight: 0.22, splitSec: 15.8, color: '#5d92b4' },
  { id: 'front', label: 'TOP 12', weight: 0.37, splitSec: 14.9, color: '#3e8bb3' },
  { id: 'button', label: 'BUTTON', weight: 0.50, splitSec: 14.2, color: '#d49a24' },
  { id: 'back', label: 'BACK 8', weight: 0.62, splitSec: 13.5, color: '#ce6b32' },
  { id: 'takeout', label: 'TAKEOUT', weight: 0.80, splitSec: 10.6, color: '#c43a34' },
  { id: 'peel', label: 'PEEL', weight: 0.96, splitSec: 8.4, color: '#942126' },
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
  club: { id: 'club', name: 'Club Pebble', muMult: 1.0, curlMult: 1.0, desc: 'Balanced glide & classic late finish' },
  fast: { id: 'fast', name: 'Keen Glacial', muMult: 0.92, curlMult: 0.92, desc: 'Crisp fast championship ice' },
  swingy: { id: 'swingy', name: 'Heavy Curl', muMult: 1.05, curlMult: 1.25, desc: 'Deep pebble with big sweeping break' },
};

export const AI_LEVELS = {
  club: { id: 'club', name: 'Club Skip', aimJitter: 0.0085, weightJitter: 0.022, sweepSkill: 0.55 },
  provincial: { id: 'provincial', name: 'Provincial', aimJitter: 0.0040, weightJitter: 0.010, sweepSkill: 0.84 },
  championship: { id: 'championship', name: 'Grand Slam', aimJitter: 0.0016, weightJitter: 0.005, sweepSkill: 0.96 },
};

export const TEAMS = {
  red: {
    id: 'red',
    name: 'CRIMSON',
    short: 'RED',
    club: 'Alderglen Crimson',
    primary: '#d02c35',
    bright: '#f25058',
    dark: '#7c1218',
    rim: '#ffc2c5',
    text: '#ffecec',
  },
  yellow: {
    id: 'yellow',
    name: 'OCHRE',
    short: 'YEL',
    club: 'Highland Ochre',
    primary: '#e0a214',
    bright: '#ffd149',
    dark: '#865b04',
    rim: '#fff0be',
    text: '#fff9e0',
  },
};

export const SWEEP_TUNING = {
  MAX_STAMINA: 100,
  DRAIN_PER_SEC: 27,
  RECOVER_PER_SEC: 24,
  PULSE_BONUS: 0.25,
};

// Full-width commanding layout at 1280x720: the top-down curling rink fills ~78% of the canvas!
export const LAYOUT = {
  WIDTH: 1280,
  HEIGHT: 720,
  TOP_BAR_H: 76,
  BOTTOM_BAR_H: 88,
  MARGIN: 10,
  // Edge-to-edge top-down sheet stage (no sidebar squeezing the ice!)
  SHEET_PANEL: { x: 10, y: 80, w: 1260, h: 546 },
  // Unobtrusive top-left Full-Sheet Minimap displayed only during 1.65x House Close-Up camera mode
  MINIMAP_RECT: { x: 26, y: 98, w: 288, h: 98 },
};

export const PALETTE = {
  hallBg: '#182129',
  cedarDark: '#3c2618',
  cedarMid: '#5a3b24',
  cedarLight: '#7c5537',
  brass: '#d7aa4f',
  brassLight: '#f4d78b',
  slateDark: '#141d24',
  slateMid: '#1f2d38',
  iceBase: '#ecf6fc',
  iceEdge: '#cfe6f4',
  ringRed: '#ce3038',
  ringBlue: '#1f5aa8',
  ringWhite: '#f8fcff',
  lineInk: 'rgba(24, 54, 82, 0.56)',
  hogInk: 'rgba(186, 40, 48, 0.78)',
};
