// Main bootstrap, 120 Hz fixed-timestep simulation loop, 4-Rink Circuit, 8 Last-Stone Puzzles,
// Instant Shot Replay ([V]), Skip Tactical Advisor ([Z/X]), and telemetry orchestration for Alderglen Pavilion v2.

import {
  SHEET,
  PHYSICS,
  LAYOUT,
  MATCH_PRESETS,
  ICE_CONDITIONS,
  SWEEP_TUNING,
  TEAMS,
} from './config.js';
import { RINKS, getRinkById, getRivalById } from './rinks.js';
import { PUZZLES, instantiatePuzzleStones } from './puzzles.js';
import { IceField } from './ice-field.js';
import {
  createDeliveredStone,
  stepPhysics,
  predictAimPaths,
  predictLiveFinish,
  weightToSpeed,
} from './physics.js';
import {
  otherTeam,
  createMatchState,
  capturePreShotState,
  enforcePostShotRules,
  finalizeEnd,
  advanceToNextEnd,
  evaluateHouse,
} from './rules.js';
import { chooseAiShot, computeAiSweepIntensity, computeSkipAdvice } from './ai-skip.js';
import { CurlingAudio } from './audio.js';
import { createTextureBank } from './textures.js';
import { RinkHud } from './hud.js';
import { InputController } from './input.js';
import { stageScreenshotScenario } from './shots.js';
import { RinkRenderer } from './renderer.js';

const STORAGE_KEY = 'alderglen_v2_progress';

function loadProgress() {
  try {
    const raw = window.localStorage?.getItem(STORAGE_KEY);
    if (!raw) return { circuitCleared: [], solvedPuzzles: {} };
    const parsed = JSON.parse(raw);
    return {
      circuitCleared: Array.isArray(parsed.circuitCleared) ? parsed.circuitCleared : [],
      solvedPuzzles: parsed.solvedPuzzles && typeof parsed.solvedPuzzles === 'object' ? parsed.solvedPuzzles : {},
    };
  } catch {
    return { circuitCleared: [], solvedPuzzles: {} };
  }
}

function saveProgress(progress) {
  try {
    window.localStorage?.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Gracefully ignore restricted storage environments
  }
}

function snapshotStonesForReplay(stones) {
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
    fadeAlpha: s.fadeAlpha ?? 1,
    path: s.path ? s.path.slice(-28) : [],
    sweptDistance: s.sweptDistance ?? 0,
  }));
}

class AlderglenGame {
  constructor() {
    this.canvas = document.getElementById('rink-canvas');
    this.canvas.width = LAYOUT.WIDTH;
    this.canvas.height = LAYOUT.HEIGHT;

    this.textures = createTextureBank();
    this.iceField = new IceField();
    this.renderer = new RinkRenderer(this.canvas, this.textures);
    this.audio = new CurlingAudio();

    const defaultRink = getRinkById('glasshouse');
    const defaultRival = getRivalById('sora');

    this.state = {
      rink: defaultRink,
      rival: defaultRival,
      cameraMode: 'full', // 'full' | 'house'
      snapCamera: false,
      phase: 'TITLE', // TITLE | AIM | AI_THINK | DELIVER | SETTLE | END_SUMMARY | MATCH_OVER | PUZZLE_RESULT | REPLAY
      menuOverlayOpen: true,

      match: createMatchState(MATCH_PRESETS.club, 'ai', defaultRival.aiLevel),
      puzzle: null,
      circuitActive: false,
      circuitStage: 0,
      progress: loadProgress(),

      iceCondition: defaultRink.iceCondition,
      iceField: this.iceField,
      stones: [],
      activeStone: null,
      preShot: null,
      aiPlan: null,
      aiThinkTimer: 0,
      settleTimer: 0,
      hitstopTimer: 0,
      toastTimer: 0,

      aim: { aimAngle: -0.068, weight: 0.50, turn: 1 },
      aimSpeed: weightToSpeed(0.50),
      aimPreview: null,
      liveFinish: null,
      liveFinishAccum: 0,
      skipAdvice: [],

      sweepIntensity: 0,
      sweepMode: 'carry',
      sweepStamina: SWEEP_TUNING.MAX_STAMINA,
      buttonSweepCarry: false,
      buttonSweepCarve: false,

      animTime: 0,
      muted: false,
      isHumanControlling: true,
      skipCallHeader: 'ALDERGLEN PAVILION · READY',
      skipCallDetail: 'Click sheet to place broom · [Z/X] Skip Calls · [Space/Shift] Sweep',
      bannerCallout: null,
      lastEndSummary: null,
      lastPuzzleResult: null,
      replayActive: false,
      hasReplay: false,
    };

    // Lightweight instant-replay recorder & playback buffer
    this.replayRecorder = null;
    this.replayTickCounter = 0;
    this.lastReplay = null;
    this.replayReturn = null;
    this.replayCursor = 0;
    this.replayLastEventFrame = -1;

    this.hud = new RinkHud({
      onSetWeight: (w) => this.updateAim({ weight: w }),
      onSetTurn: (turn) => this.updateAim({ turn }),
      onDeliver: () => this.deliverCurrentShot(),
      onApplyAdvice: (idx) => this.applyAdvice(idx),
      onSweepButton: (mode, held) => {
        this.audio.unlock();
        if (mode === 'carry') this.state.buttonSweepCarry = held;
        else this.state.buttonSweepCarve = held;
      },
      onStartMatch: (opts) => this.startNewMatch(opts),
      onStartCircuitStage: (stageIdx) => this.startCircuitStage(stageIdx),
      onContinueCircuit: () => this.continueCircuit(),
      onResetCircuit: () => this.resetCircuit(),
      onStartPuzzle: (id) => this.startPuzzle(id),
      onRetryPuzzle: () => this.retryPuzzle(),
      onNextPuzzle: () => this.nextPuzzle(),
      onAdvanceEnd: () => this.advanceEnd(),
      onRematch: () =>
        this.startNewMatch({
          rinkId: this.state.rink.id,
          rivalId: this.state.rival.id,
          preset: this.state.match.presetId,
          mode: this.state.match.mode,
          ai: this.state.match.aiLevel,
          ice: this.state.iceCondition,
          circuitActive: this.state.circuitActive,
          circuitStage: this.state.circuitStage,
        }),
      onToggleCamera: () => this.toggleCamera(),
      onStartReplay: () => this.toggleReplay(),
      onToggleMute: () => this.toggleMute(),
      onOpenMenu: (tab) => this.openMenuOverlay(tab),
      onResumeFromMenu: () => this.closeMenuOverlay(),
    });

    this.input = new InputController(this.canvas, this.renderer, {
      getState: () => this.state,
      getIceCondition: () => this.getIceCond(),
      getActiveMenuTab: () => this.hud.activeTab,
      onUserInteract: () => this.audio.unlock(),
      onUpdateAim: (patch) => this.updateAim(patch),
      onSetTurn: (turn) => this.updateAim({ turn }),
      onApplyAdvice: (idx) => this.applyAdvice(idx),
      onDeliver: () => this.deliverCurrentShot(),
      onAdvanceEnd: () => this.advanceEnd(),
      onRematch: () => {
        if (this.state.circuitActive && this.state.match.winner === 'red' && this.state.progress.circuitCleared.length < RINKS.length) {
          this.continueCircuit();
          return;
        }
        this.startNewMatch({
          rinkId: this.state.rink.id,
          rivalId: this.state.rival.id,
          preset: this.state.match.presetId,
          mode: this.state.match.mode,
          ai: this.state.match.aiLevel,
          ice: this.state.iceCondition,
          circuitActive: this.state.circuitActive,
          circuitStage: this.state.circuitStage,
        });
      },
      onRetryPuzzle: () => this.retryPuzzle(),
      onNextPuzzle: () => this.nextPuzzle(),
      onToggleCamera: () => this.toggleCamera(),
      onStartReplay: () => this.toggleReplay(),
      onToggleMute: () => this.toggleMute(),
      onToggleHelp: () => this.hud.toggleHelp(),
      onEscape: () => this.handleEscape(),
    });

    this.accumulator = 0;
    this.lastFrameTime = performance.now();
    this.isShotMode = false;

    this.exposeInspectionHandle();
    this.boot();
  }

  boot() {
    const params = new URLSearchParams(window.location.search);
    const shot = params.get('shot');
    if (shot) {
      this.isShotMode = true;
      const staged = stageScreenshotScenario(shot, {
        iceField: this.iceField,
        renderer: this.renderer,
      });
      Object.assign(this.state, staged);
      this.state.menuOverlayOpen = false;
      this.state.aimSpeed = weightToSpeed(this.state.aim.weight);
      this.state.iceField = this.iceField;
      this.hud.sync(this.state);
      this.renderer.render(this.state);
      window.__shotReady = true;
      return;
    }

    // Standard interactive boot
    this.state.iceField = this.iceField;
    this.hud.renderCircuitAndPuzzles(this.state.progress);
    this.refreshAimPreview();
    this.hud.sync(this.state);
    this.renderer.render(this.state);
    requestAnimationFrame((t) => this.loop(t));
  }

  exposeInspectionHandle() {
    window.__alderglen = {
      getState: () => ({
        phase: this.state.phase,
        rinkId: this.state.rink.id,
        rivalId: this.state.rival.id,
        iceCondition: this.state.iceCondition,
        cameraMode: this.state.cameraMode,
        replayActive: this.state.replayActive,
        hasReplay: this.state.hasReplay,
        puzzleId: this.state.puzzle?.id ?? null,
        circuitActive: this.state.circuitActive,
        end: this.state.match.end,
        totalEnds: this.state.match.totalEnds,
        hammer: this.state.match.hammer,
        currentTurn: this.state.match.currentTurn,
        score: { ...this.state.match.score },
        stonesLeft: { ...this.state.match.stonesLeft },
        activeStones: this.state.stones.filter((s) => s.active).length,
        house: evaluateHouse(this.state.stones),
        winner: this.state.match.winner,
        skipAdvice: (this.state.skipAdvice || []).map((a) => ({
          label: a.label,
          outcomeText: a.outcomeText,
          confidence: a.confidence,
          weight: a.weight,
          turn: a.turn,
        })),
        lastPuzzleResult: this.state.lastPuzzleResult
          ? { solved: this.state.lastPuzzleResult.solved, redPts: this.state.lastPuzzleResult.redPts, stars: this.state.lastPuzzleResult.stars }
          : null,
        progress: {
          circuitCleared: [...this.state.progress.circuitCleared],
          solvedPuzzles: { ...this.state.progress.solvedPuzzles },
        },
      }),
      startMatch: (opts) => this.startNewMatch(opts),
      startPuzzle: (id) => this.startPuzzle(id),
      setAim: (patch) => this.updateAim(patch),
      deliver: () => this.deliverCurrentShot(),
      advanceEnd: () => this.advanceEnd(),
      toggleCamera: (mode) => this.toggleCamera(mode),
      startReplay: () => this.startReplay(),
      applyAdvice: (idx) => this.applyAdvice(idx),
    };
  }

  getIceCond() {
    return ICE_CONDITIONS[this.state.iceCondition] ?? ICE_CONDITIONS.club;
  }

  openMenuOverlay(tab = 'match') {
    if (this.state.replayActive) this.stopReplay();
    this.state.menuOverlayOpen = true;
    this.hud.renderCircuitAndPuzzles(this.state.progress);
    this.hud.openMenu(tab, this.state.phase !== 'TITLE');
    this.hud.sync(this.state);
  }

  closeMenuOverlay() {
    if (this.state.phase === 'TITLE') return;
    this.state.menuOverlayOpen = false;
    this.hud.closeMenu();
    this.hud.sync(this.state);
  }

  handleEscape() {
    if (this.hud.isHelpOpen()) {
      this.hud.toggleHelp(false);
      return;
    }
    if (this.state.replayActive) {
      this.stopReplay();
      return;
    }
    if (this.state.menuOverlayOpen && this.state.phase !== 'TITLE') {
      this.closeMenuOverlay();
    }
  }

  // ---------- Game Modes: Bonspiel Match, 4-Rink Circuit Tour, 8 Last-Stone Puzzles ----------

  startNewMatch({
    rinkId = 'glasshouse',
    rivalId = null,
    preset = 'club',
    mode = 'ai',
    ai = null,
    ice = null,
    circuitActive = false,
    circuitStage = 0,
  } = {}) {
    this.audio.unlock();
    if (this.state.replayActive) this.stopReplay();

    const rink = getRinkById(rinkId);
    const rival = getRivalById(rivalId || rink.rivalId);
    const presetCfg = MATCH_PRESETS[preset] ?? MATCH_PRESETS.club;
    const iceId = ice && ICE_CONDITIONS[ice] ? ice : rink.iceCondition;
    const aiLevel = ai || rival.aiLevel;

    this.state.rink = rink;
    this.state.rival = rival;
    this.state.iceCondition = iceId;
    this.state.puzzle = null;
    this.state.circuitActive = Boolean(circuitActive);
    this.state.circuitStage = circuitStage;
    this.state.menuOverlayOpen = false;
    this.state.cameraMode = 'full';
    this.state.snapCamera = false;

    this.state.match = createMatchState(presetCfg, mode, aiLevel);
    this.state.stones = [];
    this.state.activeStone = null;
    this.state.preShot = null;
    this.state.lastEndSummary = null;
    this.state.lastPuzzleResult = null;
    this.state.bannerCallout = null;
    this.lastReplay = null;
    this.state.hasReplay = false;

    this.iceField.resetForEnd();
    this.renderer.clearEffects();
    this.hud.closeMenu();
    this.hud.showToast('');
    this.beginNextTurn();
  }

  startCircuitStage(stageIdx) {
    const idx = Math.max(0, Math.min(RINKS.length - 1, stageIdx));
    const rink = RINKS[idx];
    const rival = getRivalById(rink.rivalId);
    this.startNewMatch({
      rinkId: rink.id,
      rivalId: rival.id,
      preset: idx === RINKS.length - 1 ? 'championship' : 'club',
      mode: 'ai',
      ai: rival.aiLevel,
      ice: rink.iceCondition,
      circuitActive: true,
      circuitStage: idx,
    });
    this.setToast(`CIRCUIT STAGE ${idx + 1}: ${rink.name.toUpperCase()} vs ${rival.name.toUpperCase()}`, 'info', 3.0);
  }

  continueCircuit() {
    const cleared = this.state.progress.circuitCleared;
    const nextIdx = RINKS.findIndex((r) => !cleared.includes(r.id));
    this.startCircuitStage(nextIdx === -1 ? RINKS.length - 1 : nextIdx);
  }

  resetCircuit() {
    this.state.progress.circuitCleared = [];
    saveProgress(this.state.progress);
    this.hud.renderCircuitAndPuzzles(this.state.progress);
    this.setToast('4-RINK CIRCUIT TOUR RESET', 'info', 2.2);
  }

  startPuzzle(idOrNum) {
    this.audio.unlock();
    if (this.state.replayActive) this.stopReplay();

    const puzzle =
      typeof idOrNum === 'number'
        ? PUZZLES.find((p) => p.num === idOrNum) ?? PUZZLES[0]
        : PUZZLES.find((p) => p.id === idOrNum || String(p.num) === String(idOrNum)) ?? PUZZLES[0];

    const rink = getRinkById(puzzle.rinkId);
    const rival = getRivalById(rink.rivalId);

    this.state.puzzle = puzzle;
    this.state.circuitActive = false;
    this.state.rink = rink;
    this.state.rival = rival;
    this.state.iceCondition = rink.iceCondition;
    this.state.menuOverlayOpen = false;
    this.state.cameraMode = 'full';
    this.state.snapCamera = false;

    const match = createMatchState(MATCH_PRESETS.championship, 'ai', rival.aiLevel);
    match.end = 6;
    match.hammer = 'red';
    match.currentTurn = 'red';
    match.fgzStones = 0; // Last rock of End 6 — open play!
    match.shotsPlayedInEnd = 11;
    match.stonesLeft = { red: 1, yellow: 0 };
    match.score = { red: 4, yellow: 4 + puzzle.goalPoints - 1 };
    match.nextStoneId = puzzle.stones.length + 2;

    this.state.match = match;
    this.state.stones = instantiatePuzzleStones(puzzle);
    this.state.activeStone = null;
    this.state.preShot = null;
    this.state.lastEndSummary = null;
    this.state.lastPuzzleResult = null;
    this.lastReplay = null;
    this.state.hasReplay = false;

    this.iceField.resetForEnd();
    this.renderer.clearEffects();
    this.hud.closeMenu();
    this.hud.showToast('');

    this.state.isHumanControlling = true;
    this.state.phase = 'AIM';
    this.state.sweepIntensity = 0;
    this.state.sweepStamina = SWEEP_TUNING.MAX_STAMINA;
    this.state.aim = { ...puzzle.defaultAim };
    this.state.aimSpeed = weightToSpeed(this.state.aim.weight);
    this.state.bannerCallout = {
      badge: `PUZZLE ${puzzle.num} OF ${PUZZLES.length} · GOAL +${puzzle.goalPoints}`,
      title: puzzle.title.toUpperCase(),
    };
    this.state.skipCallHeader = `PUZZLE #${puzzle.num} · ${puzzle.title.toUpperCase()}`;
    this.state.skipCallDetail = puzzle.tip;

    this.refreshAimPreview();
    this.refreshSkipAdvice();
    this.hud.sync(this.state);
  }

  retryPuzzle() {
    if (!this.state.puzzle) return;
    this.startPuzzle(this.state.puzzle.id);
  }

  nextPuzzle() {
    if (!this.state.puzzle) return;
    const nextIdx = PUZZLES.findIndex((p) => p.id === this.state.puzzle.id) + 1;
    if (nextIdx < PUZZLES.length) {
      this.startPuzzle(PUZZLES[nextIdx].id);
    } else {
      this.openMenuOverlay('puzzles');
    }
  }

  // ---------- Camera, Mute, Skip Advice, Instant Replay ----------

  toggleCamera(explicitMode) {
    if (explicitMode === 'full' || explicitMode === 'house') {
      this.state.cameraMode = explicitMode;
    } else {
      this.state.cameraMode = this.state.cameraMode === 'full' ? 'house' : 'full';
    }
    this.state.snapCamera = false;
    this.setToast(
      this.state.cameraMode === 'house' ? 'CAMERA: HOUSE CLOSE-UP + MINIMAP' : 'CAMERA: FULL SHEET VIEW',
      'info',
      1.7,
    );
    this.hud.sync(this.state);
  }

  toggleMute() {
    this.state.muted = this.audio.toggleMute();
    this.hud.sync(this.state);
  }

  setToast(msg, tone = 'info', duration = 2.4) {
    this.hud.showToast(msg, tone);
    this.state.toastTimer = duration;
  }

  refreshSkipAdvice() {
    if (this.state.phase !== 'AIM' || !this.state.isHumanControlling) {
      this.state.skipAdvice = [];
      return;
    }
    const iceCond = this.getIceCond();
    this.state.skipAdvice = computeSkipAdvice({
      stones: this.state.stones,
      iceField: this.iceField,
      team: this.state.match.currentTurn,
      match: this.state.match,
      iceMuMult: iceCond.muMult,
      iceCurlMult: iceCond.curlMult,
    });
  }

  applyAdvice(idx) {
    if (this.state.phase !== 'AIM' || !this.state.isHumanControlling) return;
    const plan = (this.state.skipAdvice || [])[idx];
    if (!plan) return;
    this.updateAim({
      aimAngle: plan.aimAngle,
      weight: plan.weight,
      turn: plan.turn,
    });
    this.setToast(`SKIP CALL [${idx === 0 ? 'Z' : 'X'}]: ${plan.label} (${plan.outcomeText})`, 'info', 1.8);
  }

  toggleReplay() {
    if (this.state.replayActive) {
      this.stopReplay();
    } else {
      this.startReplay();
    }
  }

  startReplay() {
    if (!this.lastReplay || this.lastReplay.frames.length < 2) {
      this.setToast('NO DELIVERED SHOT TO REPLAY YET', 'info', 1.6);
      return false;
    }
    if (this.state.replayActive) return true;
    if (this.state.phase === 'DELIVER' || this.state.phase === 'TITLE') return false;

    this.replayReturn = {
      phase: this.state.phase,
      stones: this.state.stones,
      activeStone: this.state.activeStone,
      aimPreview: this.state.aimPreview,
      liveFinish: this.state.liveFinish,
      skipAdvice: this.state.skipAdvice,
      bannerCallout: this.state.bannerCallout,
      skipCallHeader: this.state.skipCallHeader,
      skipCallDetail: this.state.skipCallDetail,
      sweepIntensity: this.state.sweepIntensity,
      sweepMode: this.state.sweepMode,
    };

    this.state.phase = 'REPLAY';
    this.state.replayActive = true;
    this.state.aimPreview = null;
    this.state.liveFinish = null;
    this.state.bannerCallout = { badge: 'INSTANT REPLAY · 1.25×', title: 'LAST DELIVERED SHOT' };
    this.state.skipCallHeader = 'INSTANT REPLAY · 1.25×';
    this.state.skipCallDetail = 'Press [V] or [ESC] to exit replay early';

    this.replayCursor = 0;
    this.replayLastEventFrame = -1;
    this.renderer.clearEffects();
    this.applyReplayFrame(0);
    this.hud.sync(this.state);
    return true;
  }

  applyReplayFrame(idx) {
    const rec = this.lastReplay;
    if (!rec) return;
    const clamped = Math.max(0, Math.min(rec.frames.length - 1, idx));
    const frame = rec.frames[clamped];
    this.state.stones = frame.stones;
    this.state.activeStone = frame.stones.find((s) => s.id === frame.activeId) ?? null;
    this.state.sweepIntensity = frame.sweepIntensity;
    this.state.sweepMode = frame.sweepMode;

    // Trigger collision effects & sweep mist recorded up to this frame
    if (clamped > this.replayLastEventFrame) {
      for (const ev of rec.events) {
        if (ev.frame > this.replayLastEventFrame && ev.frame <= clamped) {
          this.renderer.spawnCollisionEffect(ev.col);
          this.audio.playGraniteClack(ev.col.impulse);
        }
      }
      if (this.state.activeStone && this.state.activeStone.moving && frame.sweepIntensity > 0.08) {
        const st = this.state.activeStone;
        const spd = Math.hypot(st.vx, st.vy) || 1;
        this.renderer.spawnSweepParticles(st.x, st.y, st.vx / spd, st.vy / spd, frame.sweepMode, 2);
      }
      this.replayLastEventFrame = clamped;
    }
  }

  stopReplay() {
    if (!this.state.replayActive || !this.replayReturn) return;
    const ret = this.replayReturn;
    this.replayReturn = null;
    this.state.replayActive = false;
    this.state.phase = ret.phase;
    this.state.stones = ret.stones;
    this.state.activeStone = ret.activeStone;
    this.state.aimPreview = ret.aimPreview;
    this.state.liveFinish = ret.liveFinish;
    this.state.skipAdvice = ret.skipAdvice;
    this.state.bannerCallout = ret.bannerCallout;
    this.state.skipCallHeader = ret.skipCallHeader;
    this.state.skipCallDetail = ret.skipCallDetail;
    this.state.sweepIntensity = ret.sweepIntensity;
    this.state.sweepMode = ret.sweepMode;
    this.renderer.clearEffects();
    this.audio.updateMotion(0, 0, 0.016);
    this.hud.sync(this.state);
  }

  // ---------- Turn, Aiming, Delivery, Physics & Rules ----------

  beginNextTurn() {
    const m = this.state.match;
    this.state.activeStone = null;
    this.state.liveFinish = null;
    this.state.sweepIntensity = 0;
    this.state.sweepStamina = SWEEP_TUNING.MAX_STAMINA;
    this.state.buttonSweepCarry = false;
    this.state.buttonSweepCarve = false;

    const isHuman = m.mode === 'pvp' || m.currentTurn === 'red';
    this.state.isHumanControlling = isHuman;

    const isLastRockOfMatch = m.end >= m.totalEnds && m.stonesLeft.red + m.stonesLeft.yellow === 1;
    this.state.bannerCallout = isLastRockOfMatch
      ? { badge: `FINAL END · HAMMER`, title: 'LAST STONE OF THE MATCH' }
      : null;

    if (isHuman) {
      this.state.phase = 'AIM';
      this.state.aim = { aimAngle: -0.068 * this.state.aim.turn, weight: 0.50, turn: this.state.aim.turn };
      this.state.aimSpeed = weightToSpeed(this.state.aim.weight);
      this.state.skipCallHeader = `${TEAMS[m.currentTurn].name} TO DELIVER · ROCK ${m.shotsPlayedInEnd + 1}/${m.stonesPerTeam * 2}`;
      this.state.skipCallDetail =
        m.shotsPlayedInEnd < m.fgzStones
          ? 'Free Guard Zone active · Click sheet to aim or press [Z/X] for Skip Calls'
          : 'Open play · Takeouts & peels allowed · [C] House Zoom · [Space/Shift] Sweep';
      this.refreshAimPreview();
      this.refreshSkipAdvice();
    } else {
      this.state.skipAdvice = [];
      this.startAiThink();
    }
    this.hud.sync(this.state);
  }

  startAiThink() {
    this.state.phase = 'AI_THINK';
    this.state.aiThinkTimer = 0.58;
    this.state.aimPreview = null;
    this.state.skipAdvice = [];
    const iceCond = this.getIceCond();
    this.state.aiPlan = chooseAiShot({
      stones: this.state.stones,
      iceField: this.iceField,
      team: this.state.match.currentTurn,
      match: this.state.match,
      iceMuMult: iceCond.muMult,
      iceCurlMult: iceCond.curlMult,
      style: this.state.rival?.style ?? null,
    });
    this.state.aim = {
      aimAngle: this.state.aiPlan.aimAngle,
      weight: this.state.aiPlan.weight,
      turn: this.state.aiPlan.turn,
    };
    this.state.aimSpeed = weightToSpeed(this.state.aim.weight);
    this.state.skipCallHeader = `${this.state.rival.name.toUpperCase()} · ${this.state.aiPlan.label}`;
    this.state.skipCallDetail = `${this.state.aiPlan.turn >= 0 ? 'In-Turn ↻' : 'Out-Turn ↺'} · Weight ${Math.round(this.state.aiPlan.weight * 100)}%`;
    this.hud.sync(this.state);
  }

  updateAim(patch) {
    if (this.state.phase !== 'AIM' || !this.state.isHumanControlling) return;
    if (patch.aimAngle !== undefined) {
      this.state.aim.aimAngle = Math.max(-PHYSICS.MAX_AIM_ANGLE, Math.min(PHYSICS.MAX_AIM_ANGLE, patch.aimAngle));
    }
    if (patch.weight !== undefined) {
      this.state.aim.weight = Math.max(0.10, Math.min(1.0, patch.weight));
      this.state.aimSpeed = weightToSpeed(this.state.aim.weight);
    }
    if (patch.turn !== undefined) {
      this.state.aim.turn = patch.turn >= 0 ? 1 : -1;
    }
    this.refreshAimPreview();
    this.hud.sync(this.state);
  }

  refreshAimPreview() {
    const iceCond = this.getIceCond();
    this.state.aimPreview = predictAimPaths({
      aimAngle: this.state.aim.aimAngle,
      weight: this.state.aim.weight,
      turn: this.state.aim.turn,
      existingStones: this.state.stones,
      iceField: this.iceField,
      iceMuMult: iceCond.muMult,
      iceCurlMult: iceCond.curlMult,
    });
  }

  deliverCurrentShot() {
    const m = this.state.match;
    if (this.state.phase !== 'AIM' && this.state.phase !== 'AI_THINK') return;
    const team = m.currentTurn;
    if (m.stonesLeft[team] <= 0) return;

    this.state.preShot = capturePreShotState(this.state.stones, team, m.shotsPlayedInEnd, m.fgzStones);
    const id = m.nextStoneId++;
    const stone = createDeliveredStone({
      id,
      team,
      aimAngle: this.state.aim.aimAngle,
      weight: this.state.aim.weight,
      turn: this.state.aim.turn,
    });

    m.stonesLeft[team] -= 1;
    m.shotsPlayedInEnd += 1;

    this.state.stones.push(stone);
    this.state.activeStone = stone;
    this.state.aimPreview = null;
    this.state.skipAdvice = [];
    this.state.phase = 'DELIVER';
    this.state.liveFinishAccum = 0;

    // Begin recording lightweight snapshots for Instant Replay [V]
    this.replayTickCounter = 0;
    this.replayRecorder = {
      frames: [
        {
          stones: snapshotStonesForReplay(this.state.stones),
          activeId: stone.id,
          sweepIntensity: 0,
          sweepMode: 'carry',
        },
      ],
      events: [],
    };

    this.iceField.beginStoneTrail(team, id);
    this.audio.playRelease(this.state.aim.weight);

    if (this.state.isHumanControlling) {
      this.state.skipCallHeader = `${TEAMS[team].name} STONE SLIDING`;
      this.state.skipCallDetail = 'Hold SPACE / Click = Carry Straight · SHIFT / RMB = Carve Curl';
    }
    this.hud.sync(this.state);
  }

  finishShot() {
    const m = this.state.match;
    this.iceField.endStoneTrail();
    this.audio.updateMotion(0, 0, 0.016);

    const shooterId = this.state.activeStone ? this.state.activeStone.id : -1;
    const ruled = enforcePostShotRules(this.state.preShot, this.state.stones, shooterId);
    this.state.stones = ruled.stones;

    // Finalize instant replay buffer with resting frame
    if (this.replayRecorder && this.replayRecorder.frames.length >= 2) {
      if (this.replayRecorder.frames.length < 600) {
        this.replayRecorder.frames.push({
          stones: snapshotStonesForReplay(this.state.stones),
          activeId: -1,
          sweepIntensity: 0,
          sweepMode: 'carry',
        });
      }
      this.lastReplay = this.replayRecorder;
      this.state.hasReplay = true;
    }
    this.replayRecorder = null;

    if (ruled.notice) {
      this.setToast(ruled.notice, 'warn', 3.0);
    }

    this.iceField.ageBetweenStones();
    this.state.activeStone = null;
    this.state.liveFinish = null;
    this.state.sweepIntensity = 0;

    // Puzzle Mode evaluation
    if (this.state.puzzle) {
      const pz = this.state.puzzle;
      const house = evaluateHouse(this.state.stones);
      const redPts = house.scoringTeam === 'red' ? house.points : 0;
      const solved = redPts >= pz.goalPoints;
      const stars = !solved
        ? 0
        : redPts > pz.goalPoints || (house.shotRock && house.shotRock.cm <= 36)
          ? 3
          : 2;

      if (solved) {
        const prev = this.state.progress.solvedPuzzles[pz.id] || 0;
        this.state.progress.solvedPuzzles[pz.id] = Math.max(prev, stars);
        saveProgress(this.state.progress);
      }

      this.state.lastPuzzleResult = { puzzle: pz, solved, redPts, house, stars };
      this.state.phase = 'PUZZLE_RESULT';
      this.state.bannerCallout = null;
      this.audio.playEndChime(solved);
      this.state.skipCallHeader = solved
        ? `PUZZLE #${pz.num} CLEARED · CRIMSON +${redPts}`
        : `PUZZLE #${pz.num} · SCORED +${redPts} (NEED +${pz.goalPoints})`;
      this.state.skipCallDetail = solved ? 'Press [SPACE] for Next Puzzle or [V] for Replay' : 'Press [R] to Retry immediately';
      this.hud.sync(this.state);
      return;
    }

    // Standard / Circuit End Completion
    if (m.stonesLeft.red === 0 && m.stonesLeft.yellow === 0) {
      const summary = finalizeEnd(m, this.state.stones);
      this.state.lastEndSummary = summary;
      this.state.phase = summary.matchOver ? 'MATCH_OVER' : 'END_SUMMARY';
      this.state.bannerCallout = null;
      this.audio.playEndChime(summary.matchOver);

      if (summary.matchOver && m.winner === 'red' && this.state.circuitActive) {
        if (!this.state.progress.circuitCleared.includes(this.state.rink.id)) {
          this.state.progress.circuitCleared.push(this.state.rink.id);
          saveProgress(this.state.progress);
        }
      }

      const rec = summary.endRecord;
      this.state.skipCallHeader = summary.matchOver
        ? `MATCH FINAL · ${TEAMS[m.winner].name} WINS ${m.score.red}–${m.score.yellow}`
        : rec.blank
          ? `END ${rec.end} BLANK (0–0)`
          : `END ${rec.end} · ${TEAMS[rec.scoringTeam].name} +${rec.points}`;
      this.state.skipCallDetail = summary.matchOver
        ? 'Press [ENTER] for Rematch or [V] to Replay final shot'
        : `Press [SPACE] to start End ${m.end + 1}`;
      this.hud.sync(this.state);
      return;
    }

    // Alternate turn to the other team
    const nextTeam = otherTeam(m.currentTurn);
    m.currentTurn = m.stonesLeft[nextTeam] > 0 ? nextTeam : m.currentTurn;
    this.state.phase = 'SETTLE';
    this.state.settleTimer = 0.28;
    this.hud.sync(this.state);
  }

  advanceEnd() {
    if (this.state.phase !== 'END_SUMMARY' || !this.state.lastEndSummary) return;
    const { nextHammer, nextIsExtra } = this.state.lastEndSummary;
    advanceToNextEnd(this.state.match, nextHammer, nextIsExtra);
    this.state.stones = [];
    this.state.lastEndSummary = null;
    this.state.bannerCallout = null;
    this.iceField.resetForEnd();
    this.renderer.clearEffects();
    this.hud.showToast('');
    this.beginNextTurn();
  }

  // ---------- Per-Frame Simulation Loop ----------

  stepFrame(dt) {
    this.state.animTime += dt;
    this.renderer.updateEffects(dt);

    if (this.state.toastTimer > 0) {
      this.state.toastTimer -= dt;
      if (this.state.toastTimer <= 0) this.hud.showToast('');
    }

    // Instant Replay playback at smooth 1.25x speed
    if (this.state.phase === 'REPLAY' && this.lastReplay) {
      this.replayCursor += dt * 60 * 1.25;
      const frameIdx = Math.floor(this.replayCursor);
      if (frameIdx >= this.lastReplay.frames.length + 22) {
        this.stopReplay();
        return;
      }
      this.applyReplayFrame(frameIdx);
      return;
    }

    if (this.state.menuOverlayOpen) return;

    const sweepReq = this.input.pollFrame(dt, this.state);

    if (this.state.phase === 'AI_THINK') {
      this.state.aiThinkTimer -= dt;
      if (this.state.aiThinkTimer <= 0) {
        this.deliverCurrentShot();
      }
      return;
    }

    if (this.state.phase === 'SETTLE') {
      this.state.settleTimer -= dt;
      if (this.state.settleTimer <= 0) {
        this.beginNextTurn();
      }
      return;
    }

    if (this.state.phase !== 'DELIVER') return;

    if (this.state.hitstopTimer > 0) {
      this.state.hitstopTimer -= dt;
      return;
    }

    // Determine active sweep mode & vigor
    const st = this.state.activeStone;
    let wantSweep = 0;
    let mode = 'carry';
    if (st && st.active && st.moving && !st.hitAny && st.x >= SHEET.NEAR_HOG_X * 0.72) {
      if (this.state.isHumanControlling) {
        const carve = sweepReq.carveHeld || this.state.buttonSweepCarve;
        const carry = sweepReq.carryHeld || this.state.buttonSweepCarry;
        if (carve && this.state.sweepStamina > 2) {
          wantSweep = 0.92;
          mode = 'carve';
        } else if (carry && this.state.sweepStamina > 2) {
          wantSweep = 1.0;
          mode = 'carry';
        }
      } else {
        wantSweep = computeAiSweepIntensity(st, this.state.aiPlan, this.state.stones);
        mode = 'carry';
      }
    }

    if (wantSweep > 0.05) {
      this.state.sweepStamina = Math.max(0, this.state.sweepStamina - SWEEP_TUNING.DRAIN_PER_SEC * wantSweep * dt);
      if (this.state.sweepStamina <= 0.5) wantSweep = 0;
    } else {
      this.state.sweepStamina = Math.min(SWEEP_TUNING.MAX_STAMINA, this.state.sweepStamina + SWEEP_TUNING.RECOVER_PER_SEC * dt);
    }

    this.state.sweepIntensity = wantSweep;
    this.state.sweepMode = mode;

    // Fixed-timestep 120 Hz physics stepping with rink sunBands
    const iceCond = this.getIceCond();
    const sunBands = this.state.rink?.sunBands ?? null;
    this.accumulator = Math.min(0.08, this.accumulator + dt);
    let anyMoving = true;

    while (this.accumulator >= PHYSICS.DT) {
      this.accumulator -= PHYSICS.DT;
      const res = stepPhysics(this.state.stones, this.iceField, {
        dt: PHYSICS.DT,
        shooterId: st ? st.id : -1,
        sweepIntensity: this.state.sweepIntensity,
        sweepMode: this.state.sweepMode,
        iceMuMult: iceCond.muMult,
        iceCurlMult: iceCond.curlMult,
        sunBands,
        recordVisual: true,
      });

      anyMoving = res.anyMoving;
      this.replayTickCounter++;

      // Record replay snapshots at 60 Hz (every 2nd physics tick, capped at 600 frames)
      if (this.replayRecorder && this.replayTickCounter % 2 === 0 && this.replayRecorder.frames.length < 599) {
        this.replayRecorder.frames.push({
          stones: snapshotStonesForReplay(this.state.stones),
          activeId: st ? st.id : -1,
          sweepIntensity: this.state.sweepIntensity,
          sweepMode: this.state.sweepMode,
        });
      }

      for (const col of res.collisions) {
        this.renderer.spawnCollisionEffect(col);
        this.audio.playGraniteClack(col.impulse);
        if (this.replayRecorder) {
          this.replayRecorder.events.push({
            frame: Math.max(0, this.replayRecorder.frames.length - 1),
            col: { ...col },
          });
        }
        if (col.impulse > 2.4 && this.state.hitstopTimer <= 0) {
          this.state.hitstopTimer = 0.022;
        }
      }

      if (!anyMoving) break;
    }

    // Spawn live frost spray particles while sweeping
    if (st && st.active && st.moving && this.state.sweepIntensity > 0.08) {
      const spd = Math.hypot(st.vx, st.vy) || 1;
      this.renderer.spawnSweepParticles(st.x, st.y, st.vx / spd, st.vy / spd, this.state.sweepMode, 2);
    }

    // Update continuous audio motion bed
    let maxSpeed = 0;
    for (const s of this.state.stones) {
      if (s.active) maxSpeed = Math.max(maxSpeed, Math.hypot(s.vx, s.vy));
    }
    this.audio.updateMotion(maxSpeed, this.state.sweepIntensity, dt);

    // Refresh live coast-vs-sweep finish projection ~15x/sec while gliding
    this.state.liveFinishAccum += dt;
    if (this.state.liveFinishAccum >= 0.065) {
      this.state.liveFinishAccum = 0;
      if (st && st.active && st.moving && !st.hitAny) {
        this.state.liveFinish = predictLiveFinish(
          st,
          this.state.stones,
          this.iceField,
          iceCond.muMult,
          iceCond.curlMult,
          this.state.sweepIntensity,
          this.state.sweepMode,
          sunBands,
        );
      } else {
        this.state.liveFinish = null;
      }
      this.hud.sync(this.state);
    }

    if (!anyMoving) {
      this.finishShot();
    }
  }

  loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    this.stepFrame(dt);
    this.renderer.render(this.state);
    requestAnimationFrame((t) => this.loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new AlderglenGame();
});
