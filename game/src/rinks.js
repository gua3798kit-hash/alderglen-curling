// 4 Handcrafted Alpine Bonspiel Rinks & 4 Named Rival Skips for Alderglen Pavilion.
// Each rink defines bespoke atmosphere, lighting, surrounding architecture motifs, and default ice physics.

export const RINKS = [
  {
    id: 'glasshouse',
    name: 'Alderglen Glasshouse',
    shortName: 'GLASSHOUSE',
    subtitle: 'Sunlit Birch Conservatory · Est. 1924',
    sheetTag: 'SHEET A · ALDERGLEN GLASSHOUSE',
    iceCondition: 'club',
    // Warm morning birch timber & sunlit snow skylight
    theme: 'glasshouse',
    deckColor: '#c89e6a',
    railColor: '#52341e',
    railAccent: '#e2bb62',
    backdropTop: '#d7eaf7',
    backdropBot: '#212c34',
    iceTint: '#edf7fd',
    ringOuter: '#ce3038',
    ringInner: '#1f5aa8',
    beamColor: 'rgba(255, 246, 212, 0.17)',
    // Subtle sunlit skylight thaw bands along the sheet (+5% extra glide where sunbeams warm the pebble)
    sunBands: [
      { x0: 4.5, x1: 7.4, glideBonus: 0.05 },
      { x0: 10.6, x1: 13.4, glideBonus: 0.05 },
    ],
    rivalId: 'maren',
  },
  {
    id: 'boathouse',
    name: 'Tarnmere Boathouse',
    shortName: 'TARNMERE',
    subtitle: 'Alpine Lake Timber Wharf · Keen Glacial Ice',
    sheetTag: 'SHEET B · TARNMERE BOATHOUSE',
    iceCondition: 'fast',
    theme: 'boathouse',
    deckColor: '#7a5c44',
    railColor: '#2d3e4a',
    railAccent: '#d9b566',
    backdropTop: '#163245',
    backdropBot: '#0f202d',
    iceTint: '#e5f5fd',
    ringOuter: '#c8343d',
    ringInner: '#175e96',
    beamColor: 'rgba(255, 218, 138, 0.13)',
    sunBands: [{ x0: 7.0, x1: 11.2, glideBonus: 0.04 }],
    rivalId: 'sora',
  },
  {
    id: 'lodge',
    name: 'Kestrel Ridge Lodge',
    shortName: 'KESTREL RIDGE',
    subtitle: 'Twilight Snow Chalets · Heavy Swingy Curl',
    sheetTag: 'SHEET C · KESTREL RIDGE LODGE',
    iceCondition: 'swingy',
    theme: 'lodge',
    deckColor: '#66432b',
    railColor: '#362114',
    railAccent: '#f0b84b',
    backdropTop: '#1a2740',
    backdropBot: '#121b2c',
    iceTint: '#e8f3fc',
    ringOuter: '#cf323a',
    ringInner: '#2158a6',
    beamColor: 'rgba(255, 198, 110, 0.15)',
    sunBands: [{ x0: 9.8, x1: 13.8, glideBonus: 0.04 }],
    rivalId: 'callum',
  },
  {
    id: 'grandhall',
    name: 'Cairnstone Grand Hall',
    shortName: 'CAIRNSTONE',
    subtitle: 'Championship Bonspiel Arena · Final Ice',
    sheetTag: 'CHAMPIONSHIP SHEET · CAIRNSTONE HALL',
    iceCondition: 'fast',
    theme: 'grandhall',
    deckColor: '#8e6844',
    railColor: '#25313c',
    railAccent: '#f2ca68',
    backdropTop: '#243442',
    backdropBot: '#151e26',
    iceTint: '#eef8fe',
    ringOuter: '#cc2b34',
    ringInner: '#1b55a6',
    beamColor: 'rgba(255, 250, 230, 0.15)',
    sunBands: [],
    rivalId: 'henrik',
  },
];

export const RIVAL_SKIPS = {
  maren: {
    id: 'maren',
    name: 'Maren Lind',
    title: 'Draw & Freeze Tactician',
    club: 'Fjordview C.C.',
    aiLevel: 'club',
    style: { drawBias: 1.18, takeoutBias: 0.92, guardBias: 1.15 },
    quote: 'Build a guard wall, hide behind granite, and force the thin draw.',
  },
  sora: {
    id: 'sora',
    name: 'Sora Takahashi',
    title: 'Glaze-Lane Architect',
    club: 'Karuizawa Ice',
    aiLevel: 'provincial',
    style: { drawBias: 1.10, takeoutBias: 1.05, guardBias: 1.08 },
    quote: 'Polish an early fast track and ride it straight onto the button.',
  },
  callum: {
    id: 'callum',
    name: 'Callum Reid',
    title: 'Peel & Double-Takeout Striker',
    club: 'Strathmore Granite',
    aiLevel: 'provincial',
    style: { drawBias: 0.92, takeoutBias: 1.24, guardBias: 0.85 },
    quote: 'Clear the front, keep the rings clean, and blast out shot rock.',
  },
  henrik: {
    id: 'henrik',
    name: 'Henrik Solberg',
    title: 'Grand Slam Champion',
    club: 'Oslo Royal Sheet',
    aiLevel: 'championship',
    style: { drawBias: 1.06, takeoutBias: 1.12, guardBias: 1.05 },
    quote: 'Precision weight to the centimeter — every last rock counts.',
  },
};

export function getRinkById(id) {
  return RINKS.find((r) => r.id === id) ?? RINKS[0];
}

export function getRivalById(id) {
  return RIVAL_SKIPS[id] ?? RIVAL_SKIPS.sora;
}
