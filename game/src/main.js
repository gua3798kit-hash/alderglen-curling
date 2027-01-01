// Main bootstrap, 120 Hz fixed-timestep simulation loop, state machine, and orchestration for Alderglen Pavilion.

import {
  SHEET,
  PHYSICS,
  LAYOUT,
  MATCH_PRESETS,
  AI_LEVELS,
  ICE_CONDITIONS,
  SWEEP_TUNING,
  TEAMS,
} from './config.js';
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
import { chooseAiShot, computeAiSweepIntensity } from './ai-skip.js';
import { CurlingAudio } from './audio.js';
import { createTextureBank } from './textures.js';
import { RinkRenderer } from './renderer.js';
import { RinkHud } from './hud.js';
import { InputController } from './input.js';
import { stageScreenshotScenario } from './shots.js';

class AlderglenGame {
  constructor() {
    this.canvas = document.getElementById('rink-canvas');
    this.canvas.width = LAYOUT.WIDTH;
    this.canvas.height = LAYOUT.HEIGHT;

    this.textures = createTextureBank();
    this.iceField = new IceField();
    this.renderer = new RinkRenderer(this.canvas, this.textures);
    this.audio = new CurlingAudio();

    this.state = {
      phase: 'TITLE', // TITLE | AIM | AI_THINK | DELIVER | SETTLE | END_SUMMARY | MATCH_OVER
      match: createMatchState(MATCH_PRESETS.club, 'ai', 'provincial'),
      iceCondition: 'club',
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

      sweepIntensity: 0,
      sweepMode: 'carry',
      sweepStamina: SWEEP_TUNING.MAX_STAMINA,
      buttonSweepCarry: false,
      buttonSweepCarve: false,

      animTime: 0,
      muted: false,
      isHumanControlling: true,
      skipCallHeader: 'ALDERGLEN PAVILION · READY',
      skipCallDetail: 'Aim on sheet or House Zoom · Hold Space to Sweep Carry, Shift to Carve',
      lastEndSummary: null,
    };

    this.hud = new RinkHud({
      onSetWeight: (w) => this.updateAim({ weight: w }),
      onSetTurn: (turn) => this.updateAim({ turn }),
      onDeliver: () => this.deliverCurrentShot(),
      onSweepButton: (mode, held) => {
        this.audio.unlock();
        if (mode === 'carry') this.state.buttonSweepCarry = held;
        else this.state.buttonSweepCarve = held;
      },
      onStartMatch: (opts) => this.startNewMatch(opts),
      onAdvanceEnd: () => this.advanceEnd(),
      onRematch: () =>
        this.startNewMatch({
          preset: this.state.match.presetId,
          mode: this.state.match.mode,
          ai: this.state.match.aiLevel,
          ice: this.state.iceCondition,
        }),
      onShowTitle: () => {
        this.state.phase = 'TITLE';
        this.hud.showToast('');
        this.hud.sync(this.state);
      },
      onCycleMode: () => this.cycleMode(),
      onCycleIce: () => this.cycleIce(),
      onToggleMute: () => this.toggleMute(),
    });

    this.input = new InputController(this.canvas, this.renderer, {
      getState: () => this.state,
      getIceCondition: () => ICE_CONDITIONS[this.state.iceCondition] ?? ICE_CONDITIONS.club,
      onUserInteract: () => this.audio.unlock(),
      onUpdateAim: (patch) => this.updateAim(patch),
      onSetTurn: (turn) => this.updateAim({ turn }),
      onDeliver: () => this.deliverCurrentShot(),
      onAdvanceEnd: () => this.advanceEnd(),
      onRematch: () =>
        this.startNewMatch({
          preset: this.state.match.presetId,
          mode: this.state.match.mode,
          ai: this.state.match.aiLevel,
          ice: this.state.iceCondition,
        }),
      onToggleMute: () => this.toggleMute(),
      onToggleHelp: () => this.hud.toggleHelp(),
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
      this.state.aimSpeed = weightToSpeed(this.state.aim.weight);
      this.state.iceField = this.iceField;
      this.hud.sync(this.state);
      this.renderer.render(this.state);
      window.__shotReady = true;
      return;
    }

    // Standard live interactive boot: show lively sunlit rink behind clean start card
    this.state.iceField = this.iceField;
    this.refreshAimPreview();
    this.hud.sync(this.state);
    this.renderer.render(this.state);
    requestAnimationFrame((t) => this.loop(t));
  }

  exposeInspectionHandle() {
    window.__alderglen = {
      getState: () => ({
        phase: this.state.phase,
        end: this.state.match.end,
        totalEnds: this.state.match.totalEnds,
        hammer: this.state.match.hammer,
        currentTurn: this.state.match.currentTurn,
        score: { ...this.state.match.score },
        stonesLeft: { ...this.state.match.stonesLeft },
        activeStones: this.state.stones.filter((s) => s.active).length,
        house: evaluateHouse(this.state.stones),
        winner: this.state.match.winner,
      }),
      startMatch: (opts) => this.startNewMatch(opts),
      setAim: (patch) => this.updateAim(patch),
      deliver: () => this.deliverCurrentShot(),
      advanceEnd: () => this.advanceEnd(),
    };
  }

  getIceCond() {
    return ICE_CONDITIONS[this.state.iceCondition] ?? ICE_CONDITIONS.club;
  }

  startNewMatch({ preset = 'club', mode = 'ai', ai = 'provincial', ice = 'club' } = {}) {
    this.audio.unlock();
    const presetCfg = MATCH_PRESETS[preset] ?? MATCH_PRESETS.club;
    this.state.iceCondition = ICE_CONDITIONS[ice] ? ice : 'club';
    this.state.match = createMatchState(presetCfg, mode, ai);
    this.state.stones = [];
    this.state.activeStone = null;
    this.state.preShot = null;
    this.state.lastEndSummary = null;
    this.iceField.resetForEnd();
    this.renderer.clearEffects();
    this.hud.showToast('');
    this.beginNextTurn();
  }

  cycleMode() {
    const m = this.state.match;
    if (m.mode === 'pvp') {
      m.mode = 'ai';
      m.aiLevel = 'club';
    } else if (m.aiLevel === 'club') {
      m.aiLevel = 'provincial';
    } else if (m.aiLevel === 'provincial') {
      m.aiLevel = 'championship';
    } else {
      m.mode = 'pvp';
    }
    this.state.isHumanControlling = m.mode === 'pvp' || m.currentTurn === 'red';
    if (!this.state.isHumanControlling && this.state.phase === 'AIM') {
      this.startAiThink();
    }
    this.hud.sync(this.state);
  }

  cycleIce() {
    const order = ['club', 'fast', 'swingy'];
    const idx = order.indexOf(this.state.iceCondition);
    this.state.iceCondition = order[(idx + 1) % order.length];
    this.refreshAimPreview();
    this.setToast(`ICE SURFACE: ${this.getIceCond().name.toUpperCase()} — ${this.getIceCond().desc}`, 'info');
    this.hud.sync(this.state);
  }

  toggleMute() {
    this.state.muted = this.audio.toggleMute();
    this.hud.sync(this.state);
  }

  setToast(msg, tone = 'info', duration = 2.6) {
    this.hud.showToast(msg, tone);
    this.state.toastTimer = duration;
  }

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

    if (isHuman) {
      this.state.phase = 'AIM';
      // Sensible default aim pointed toward the button so first-time players can throw immediately
      this.state.aim = { aimAngle: -0.068 * this.state.aim.turn, weight: 0.50, turn: this.state.aim.turn };
      this.state.aimSpeed = weightToSpeed(this.state.aim.weight);
      this.state.skipCallHeader = `${TEAMS[m.currentTurn].name} TO DELIVER · ROCK ${m.shotsPlayedInEnd + 1}/${m.stonesPerTeam * 2}`;
      this.state.skipCallDetail =
        m.shotsPlayedInEnd < m.fgzStones
          ? 'Free Guard Zone active · Click sheet or House Zoom to aim'
          : 'Open play · Takeouts & peels allowed · Hold Space to sweep';
      this.refreshAimPreview();
    } else {
      this.startAiThink();
    }
    this.hud.sync(this.state);
  }

  startAiThink() {
    this.state.phase = 'AI_THINK';
    this.state.aiThinkTimer = 0.55;
    this.state.aimPreview = null;
    const iceCond = this.getIceCond();
    this.state.aiPlan = chooseAiShot({
      stones: this.state.stones,
      iceField: this.iceField,
      team: this.state.match.currentTurn,
      match: this.state.match,
      iceMuMult: iceCond.muMult,
      iceCurlMult: iceCond.curlMult,
    });
    this.state.aim = {
      aimAngle: this.state.aiPlan.aimAngle,
      weight: this.state.aiPlan.weight,
      turn: this.state.aiPlan.turn,
    };
    this.state.aimSpeed = weightToSpeed(this.state.aim.weight);
    this.state.skipCallHeader = `YELLOW AI SKIP · ${this.state.aiPlan.label}`;
    this.state.skipCallDetail = `Turn: ${this.state.aiPlan.turn >= 0 ? 'In-Turn ↻' : 'Out-Turn ↺'} · Weight ${Math.round(this.state.aiPlan.weight * 100)}%`;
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
    this.state.phase = 'DELIVER';
    this.state.liveFinishAccum = 0;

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

    if (ruled.notice) {
      this.setToast(ruled.notice, 'warn', 3.0);
    }

    this.iceField.ageBetweenStones();
    this.state.activeStone = null;
    this.state.liveFinish = null;
    this.state.sweepIntensity = 0;

    // Check if end is complete (both teams have thrown all stones)
    if (m.stonesLeft.red === 0 && m.stonesLeft.yellow === 0) {
      const summary = finalizeEnd(m, this.state.stones);
      this.state.lastEndSummary = summary;
      this.state.phase = summary.matchOver ? 'MATCH_OVER' : 'END_SUMMARY';
      this.audio.playEndChime(summary.matchOver);

      const rec = summary.endRecord;
      this.state.skipCallHeader = summary.matchOver
        ? `MATCH FINAL · ${TEAMS[m.winner].name} WINS ${m.score.red}–${m.score.yellow}`
        : rec.blank
          ? `END ${rec.end} BLANK (0–0)`
          : `END ${rec.end} · ${TEAMS[rec.scoringTeam].name} +${rec.points}`;
      this.state.skipCallDetail = summary.matchOver
        ? 'Press Enter or click Rematch to play again'
        : `Press Space / Enter to start End ${m.end + 1}`;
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
    this.iceField.resetForEnd();
    this.renderer.clearEffects();
    this.hud.showToast('');
    this.beginNextTurn();
  }

  stepFrame(dt) {
    this.state.animTime += dt;
    this.renderer.updateEffects(dt);

    if (this.state.toastTimer > 0) {
      this.state.toastTimer -= dt;
      if (this.state.toastTimer <= 0) this.hud.showToast('');
    }

    // Poll keyboard & pointer input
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

    // Brief tactical hitstop on heavy granite collisions for tactile punch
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

    // Fixed-timestep 120 Hz physics stepping
    const iceCond = this.getIceCond();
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
        recordVisual: true,
      });

      anyMoving = res.anyMoving;

      for (const col of res.collisions) {
        this.renderer.spawnCollisionEffect(col);
        this.audio.playGraniteClack(col.impulse);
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
