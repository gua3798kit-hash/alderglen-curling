// Unified Mouse & Keyboard controller for Alderglen Pavilion:
// - Click/drag on Main Sheet OR House Zoom Loupe to aim the Skip's broom
// - Drag-and-release OR Enter/Button to deliver; Right-click or Q/E toggles In-Turn/Out-Turn
// - Keys 1-5 select shot weight presets; Arrows/WASD/Wheel fine-tune aim & weight
// - Hold Space / Left-Click during slide for Carry Sweep; Shift / Right-Click for Carve Curl

import { SHEET, PHYSICS, WEIGHT_ZONES } from './config.js';
import { solveDrawToPoint } from './physics.js';

export class InputController {
  constructor(canvas, renderer, callbacks) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.cb = callbacks;

    this.keys = new Set();
    this.pointerSweepCarry = false;
    this.pointerSweepCarve = false;
    this.draggingAim = false;
    this.dragStartPx = null;

    this.bindEvents();
  }

  getCanvasCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.canvas.width / rect.width;
    const scaleY = this.canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  }

  aimTowardWorld(wx, wy, adjustWeight = true) {
    const state = this.cb.getState();
    if (state.phase !== 'AIM' || !state.isHumanControlling) return;

    const currentWeight = state.aim.weight;
    const clampedX = Math.max(SHEET.FAR_HOG_X + 0.45, Math.min(SHEET.BACK_LINE_X - 0.1, wx));
    const clampedY = Math.max(-SHEET.HALF_WIDTH + 0.35, Math.min(SHEET.HALF_WIDTH - 0.35, wy));

    // If the player already chose Takeout / Peel weight (>= 0.72), preserve heavy weight and aim cleanly at target!
    if (currentWeight >= 0.72 || !adjustWeight) {
      const dx = Math.max(4.0, clampedX - SHEET.RELEASE_X);
      const curlComp = (state.aim.turn >= 0 ? 1 : -1) * (currentWeight > 0.85 ? 0.16 : 0.30) * Math.pow(dx / (SHEET.TEE_X - SHEET.RELEASE_X), 1.25);
      const angle = Math.max(-PHYSICS.MAX_AIM_ANGLE, Math.min(PHYSICS.MAX_AIM_ANGLE, Math.atan2(clampedY - curlComp, dx)));
      this.cb.onUpdateAim({ aimAngle: angle });
      return;
    }

    const iceCond = this.cb.getIceCondition();
    const sol = solveDrawToPoint(clampedX, clampedY, state.aim.turn, state.iceField, iceCond.muMult, iceCond.curlMult);
    this.cb.onUpdateAim({ aimAngle: sol.aimAngle, weight: sol.weight });
  }

  bindEvents() {
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('pointerdown', (e) => {
      this.cb.onUserInteract();
      const state = this.cb.getState();

      if (state.phase === 'DELIVER' && state.isHumanControlling) {
        if (e.button === 2) {
          this.pointerSweepCarve = true;
        } else {
          this.pointerSweepCarry = true;
        }
        return;
      }

      if (state.phase === 'AIM' && state.isHumanControlling) {
        if (e.button === 2) {
          this.cb.onSetTurn(-state.aim.turn);
          return;
        }
        const px = this.getCanvasCoords(e);
        const world = this.renderer.pxToWorld(px.x, px.y);
        if (world) {
          this.draggingAim = true;
          this.dragStartPx = px;
          this.aimTowardWorld(world.x, world.y, true);
          this.canvas.setPointerCapture?.(e.pointerId);
        }
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.draggingAim) return;
      const px = this.getCanvasCoords(e);
      const world = this.renderer.pxToWorld(px.x, px.y);
      if (world) {
        this.aimTowardWorld(world.x, world.y, true);
      }
    });

    const endPointer = () => {
      this.draggingAim = false;
      this.pointerSweepCarry = false;
      this.pointerSweepCarve = false;
    };
    window.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);

    // Mouse wheel smoothly adjusts shot weight during AIM
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        const state = this.cb.getState();
        if (state.phase !== 'AIM' || !state.isHumanControlling) return;
        e.preventDefault();
        const delta = e.deltaY < 0 ? 0.025 : -0.025;
        this.cb.onUpdateAim({ weight: Math.max(0.10, Math.min(1.0, state.aim.weight + delta)) });
      },
      { passive: false },
    );

    window.addEventListener('keydown', (e) => {
      this.cb.onUserInteract();
      const code = e.code;
      this.keys.add(code);

      const state = this.cb.getState();
      if (code === 'KeyM') {
        this.cb.onToggleMute();
        return;
      }
      if (code === 'KeyH') {
        this.cb.onToggleHelp();
        return;
      }

      if (state.phase === 'END_SUMMARY' && (code === 'Space' || code === 'Enter')) {
        e.preventDefault();
        this.cb.onAdvanceEnd();
        return;
      }
      if (state.phase === 'MATCH_OVER' && (code === 'Space' || code === 'Enter')) {
        e.preventDefault();
        this.cb.onRematch();
        return;
      }
      if (state.phase === 'TITLE' && (code === 'Space' || code === 'Enter')) {
        e.preventDefault();
        document.getElementById('btn-start-match')?.click();
        return;
      }

      if (state.phase === 'AIM' && state.isHumanControlling) {
        if (code === 'KeyQ') {
          this.cb.onSetTurn(-1);
        } else if (code === 'KeyE') {
          this.cb.onSetTurn(1);
        } else if (code === 'Enter' || code === 'Space') {
          e.preventDefault();
          this.cb.onDeliver();
        } else if (code >= 'Digit1' && code <= 'Digit5') {
          const idx = Number(code.slice(5)) - 1;
          const mapIdx = [0, 1, 2, 4, 5][idx];
          const z = WEIGHT_ZONES[mapIdx];
          if (z) this.cb.onUpdateAim({ weight: z.weight });
        }
      } else if (state.phase === 'DELIVER' && (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight')) {
        e.preventDefault();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
  }

  /** Per-frame continuous keyboard aiming adjustment & sweep intent query. */
  pollFrame(dt, state) {
    if (state.phase === 'AIM' && state.isHumanControlling) {
      let dAngle = 0;
      let dWeight = 0;
      if (this.keys.has('ArrowLeft') || this.keys.has('KeyA')) dAngle -= 0.14 * dt;
      if (this.keys.has('ArrowRight') || this.keys.has('KeyD')) dAngle += 0.14 * dt;
      if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) dWeight += 0.34 * dt;
      if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) dWeight -= 0.34 * dt;

      if (dAngle !== 0 || dWeight !== 0) {
        this.cb.onUpdateAim({
          aimAngle: Math.max(-PHYSICS.MAX_AIM_ANGLE, Math.min(PHYSICS.MAX_AIM_ANGLE, state.aim.aimAngle + dAngle)),
          weight: Math.max(0.10, Math.min(1.0, state.aim.weight + dWeight)),
        });
      }
    }

    const carryHeld = this.keys.has('Space') || this.pointerSweepCarry;
    const carveHeld = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.pointerSweepCarve;
    return { carryHeld, carveHeld };
  }
}
