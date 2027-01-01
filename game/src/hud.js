// Full-width Club Hang-Board Scoreboard, 88px Bottom Control Deck, Skip's Two-Plan Advisor,
// 4-Rink Bonspiel Circuit Tour, 8 Last-Stone Puzzles selector, and non-overlapping result overlays.

import { TEAMS, WEIGHT_ZONES, ICE_CONDITIONS } from './config.js';
import { RINKS, getRinkById, getRivalById } from './rinks.js';
import { PUZZLES } from './puzzles.js';
import { estimateHogSplitSec } from './physics.js';

export class RinkHud {
  constructor(handlers) {
    this.handlers = handlers;
    this.activeTab = 'match';

    this.el = {
      rinkPill: document.getElementById('rink-pill'),
      endBadge: document.getElementById('end-badge'),
      hammerBadge: document.getElementById('hammer-badge'),
      scoreGrid: document.getElementById('score-grid'),
      redRacks: document.getElementById('red-racks'),
      yellowRacks: document.getElementById('yellow-racks'),

      btnCamera: document.getElementById('btn-camera'),
      btnReplay: document.getElementById('btn-replay'),
      btnMute: document.getElementById('btn-mute'),
      btnPuzzles: document.getElementById('btn-puzzles'),
      btnMenu: document.getElementById('btn-menu'),

      skipAdvisor: document.getElementById('skip-advisor'),
      skipAdvisorCards: document.getElementById('skip-advisor-cards'),

      weightSlider: document.getElementById('weight-slider'),
      weightFill: document.getElementById('weight-fill'),
      weightReadout: document.getElementById('weight-readout'),
      presetRow: document.getElementById('weight-presets'),

      btnOutTurn: document.getElementById('btn-out-turn'),
      btnInTurn: document.getElementById('btn-in-turn'),

      btnCarrySweep: document.getElementById('btn-carry-sweep'),
      btnCarveSweep: document.getElementById('btn-carve-sweep'),
      staminaFill: document.getElementById('stamina-fill'),
      staminaVal: document.getElementById('stamina-val'),

      btnDeliver: document.getElementById('btn-deliver'),

      toastBanner: document.getElementById('toast-banner'),
      titleOverlay: document.getElementById('title-overlay'),
      endOverlay: document.getElementById('end-overlay'),
      helpOverlay: document.getElementById('help-overlay'),

      rinkPicker: document.getElementById('rink-picker'),
      circuitStages: document.getElementById('circuit-stages'),
      circuitSummary: document.getElementById('circuit-progress-summary'),
      btnCircuitContinue: document.getElementById('btn-circuit-continue'),
      btnCircuitReset: document.getElementById('btn-circuit-reset'),
      puzzleGrid: document.getElementById('puzzle-grid'),
      puzzleSummary: document.getElementById('puzzle-progress-summary'),
      btnCloseMenu: document.getElementById('btn-close-menu'),
    };

    this.renderRinkPicker();
    this.bindControls();
  }

  renderRinkPicker() {
    if (!this.el.rinkPicker) return;
    this.el.rinkPicker.innerHTML = RINKS.map((rink, idx) => {
      const rival = getRivalById(rink.rivalId);
      const ice = ICE_CONDITIONS[rink.iceCondition] ?? ICE_CONDITIONS.club;
      return `<label class="rink-card">
        <input type="radio" name="rink" value="${rink.id}" ${idx === 0 ? 'checked' : ''} />
        <div class="rink-card-inner">
          <div class="rink-card-swatch" style="background: linear-gradient(90deg, ${rink.railColor}, ${rink.deckColor}, ${rink.railAccent});"></div>
          <div class="rink-card-name">${rink.name}</div>
          <div class="rink-card-sub">${ice.name} · vs ${rival.name}</div>
          <div class="rink-card-tag">${rink.shortName}</div>
        </div>
      </label>`;
    }).join('');
  }

  setModalTab(tabName) {
    this.activeTab = tabName;
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('hidden', panel.id !== `tab-${tabName}`);
      panel.classList.toggle('active', panel.id === `tab-${tabName}`);
    });
  }

  openMenu(tabName = 'match', canResume = false) {
    this.setModalTab(tabName);
    if (this.el.btnCloseMenu) {
      this.el.btnCloseMenu.classList.toggle('hidden', !canResume);
    }
    this.el.titleOverlay?.classList.remove('hidden');
  }

  closeMenu() {
    this.el.titleOverlay?.classList.add('hidden');
  }

  bindControls() {
    // Modal tabs
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.setModalTab(btn.dataset.tab));
    });

    // Rink selection gently syncs native rival & ice defaults while staying customizable
    this.el.rinkPicker?.addEventListener('change', (e) => {
      const input = e.target.closest('input[name="rink"]');
      if (!input) return;
      const rink = getRinkById(input.value);
      const oppChecked = document.querySelector('input[name="opponent"]:checked')?.value;
      if (oppChecked !== 'pvp') {
        const oppInput = document.querySelector(`input[name="opponent"][value="${rink.rivalId}"]`);
        if (oppInput) oppInput.checked = true;
      }
      const iceInput = document.querySelector(`input[name="icesurf"][value="${rink.iceCondition}"]`);
      if (iceInput) iceInput.checked = true;
    });

    // Weight presets & slider
    this.el.presetRow?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-weight]');
      if (!btn) return;
      this.handlers.onSetWeight(Number(btn.dataset.weight));
    });

    this.el.weightSlider?.addEventListener('input', (e) => {
      this.handlers.onSetWeight(Number(e.target.value) / 100);
    });

    // Handle turn & deliver
    this.el.btnOutTurn?.addEventListener('click', () => this.handlers.onSetTurn(-1));
    this.el.btnInTurn?.addEventListener('click', () => this.handlers.onSetTurn(1));
    this.el.btnDeliver?.addEventListener('click', () => this.handlers.onDeliver());

    // Hold-to-sweep buttons
    const bindSweepBtn = (btn, mode) => {
      if (!btn) return;
      const start = (e) => {
        e.preventDefault();
        this.handlers.onSweepButton(mode, true);
      };
      const stop = () => this.handlers.onSweepButton(mode, false);
      btn.addEventListener('pointerdown', start);
      window.addEventListener('pointerup', stop);
      btn.addEventListener('pointerleave', stop);
    };
    bindSweepBtn(this.el.btnCarrySweep, 'carry');
    bindSweepBtn(this.el.btnCarveSweep, 'carve');

    // Skip Advisor clickable tactical plan cards
    this.el.skipAdvisorCards?.addEventListener('click', (e) => {
      const card = e.target.closest('.advice-card[data-idx]');
      if (!card) return;
      this.handlers.onApplyAdvice(Number(card.dataset.idx));
    });

    // Top bar toolbar buttons
    this.el.btnCamera?.addEventListener('click', () => this.handlers.onToggleCamera());
    this.el.btnReplay?.addEventListener('click', () => this.handlers.onStartReplay());
    this.el.btnMute?.addEventListener('click', () => this.handlers.onToggleMute());
    this.el.btnPuzzles?.addEventListener('click', () => this.handlers.onOpenMenu('puzzles'));
    this.el.btnMenu?.addEventListener('click', () => this.handlers.onOpenMenu('match'));

    // Modal header utility links
    document.getElementById('btn-open-rules')?.addEventListener('click', () => this.toggleHelp(true));
    this.el.btnCloseMenu?.addEventListener('click', () => this.handlers.onResumeFromMenu());

    // Start Bonspiel Match CTA
    document.getElementById('btn-start-match')?.addEventListener('click', () => {
      const rinkId = document.querySelector('input[name="rink"]:checked')?.value || 'glasshouse';
      const preset = document.querySelector('input[name="preset"]:checked')?.value || 'club';
      const opponent = document.querySelector('input[name="opponent"]:checked')?.value || 'sora';
      const ice = document.querySelector('input[name="icesurf"]:checked')?.value || 'club';
      const mode = opponent === 'pvp' ? 'pvp' : 'ai';
      const rival = mode === 'ai' ? getRivalById(opponent) : getRivalById(getRinkById(rinkId).rivalId);
      this.handlers.onStartMatch({
        rinkId,
        rivalId: rival.id,
        preset,
        mode,
        ai: rival.aiLevel,
        ice,
        circuitActive: false,
      });
    });

    // 4-Rink Circuit Tour clicks
    this.el.circuitStages?.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-stage]');
      if (!btn) return;
      this.handlers.onStartCircuitStage(Number(btn.dataset.stage));
    });
    this.el.btnCircuitContinue?.addEventListener('click', () => this.handlers.onContinueCircuit());
    this.el.btnCircuitReset?.addEventListener('click', () => this.handlers.onResetCircuit());

    // 8 Last-Stone Puzzles clicks
    this.el.puzzleGrid?.addEventListener('click', (e) => {
      const card = e.target.closest('.puzzle-card[data-puzzle]');
      if (!card) return;
      this.handlers.onStartPuzzle(card.dataset.puzzle);
    });

    // Help & End/Victory/Puzzle Result card actions
    document.getElementById('btn-close-help')?.addEventListener('click', () => this.toggleHelp(false));
    document.getElementById('btn-next-end')?.addEventListener('click', () => this.handlers.onAdvanceEnd());
    document.getElementById('btn-next-circuit')?.addEventListener('click', () => this.handlers.onContinueCircuit());
    document.getElementById('btn-rematch')?.addEventListener('click', () => this.handlers.onRematch());
    document.getElementById('btn-retry-puzzle')?.addEventListener('click', () => this.handlers.onRetryPuzzle());
    document.getElementById('btn-next-puzzle')?.addEventListener('click', () => this.handlers.onNextPuzzle());
    document.getElementById('btn-end-replay')?.addEventListener('click', () => this.handlers.onStartReplay());
    document.getElementById('btn-end-menu')?.addEventListener('click', () => this.handlers.onOpenMenu('match'));
  }

  toggleHelp(force) {
    if (!this.el.helpOverlay) return;
    const show = force === undefined ? this.el.helpOverlay.classList.contains('hidden') : force;
    this.el.helpOverlay.classList.toggle('hidden', !show);
  }

  isHelpOpen() {
    return this.el.helpOverlay && !this.el.helpOverlay.classList.contains('hidden');
  }

  showToast(text, tone = 'info') {
    if (!this.el.toastBanner) return;
    if (!text) {
      this.el.toastBanner.classList.add('hidden');
      return;
    }
    this.el.toastBanner.textContent = text;
    this.el.toastBanner.dataset.tone = tone;
    this.el.toastBanner.classList.remove('hidden');
  }

  renderCircuitAndPuzzles(progress) {
    const cleared = progress?.circuitCleared ?? [];
    const solved = progress?.solvedPuzzles ?? {};

    // 4-Rink Circuit Tour cards
    if (this.el.circuitSummary) {
      this.el.circuitSummary.textContent = `TROPHIES: ${cleared.length} / ${RINKS.length}`;
    }
    const nextStageIdx = Math.min(
      RINKS.length - 1,
      RINKS.findIndex((r) => !cleared.includes(r.id)) === -1
        ? RINKS.length - 1
        : RINKS.findIndex((r) => !cleared.includes(r.id)),
    );
    if (this.el.btnCircuitContinue) {
      this.el.btnCircuitContinue.textContent =
        cleared.length >= RINKS.length
          ? 'DEFEND CHAMPIONSHIP AT CAIRNSTONE'
          : `PLAY STAGE ${nextStageIdx + 1}: ${RINKS[nextStageIdx].shortName}`;
    }
    if (this.el.circuitStages) {
      this.el.circuitStages.innerHTML = RINKS.map((rink, idx) => {
        const rival = getRivalById(rink.rivalId);
        const isCleared = cleared.includes(rink.id);
        const isNext = !isCleared && idx === nextStageIdx;
        const status = isCleared ? '🏆 WON' : isNext ? '★ NEXT' : `STAGE ${idx + 1}`;
        return `<div class="circuit-stage-card ${isCleared ? 'is-cleared' : isNext ? 'is-next' : ''}">
          <div class="stage-top"><span>STAGE ${idx + 1}</span><span>${status}</span></div>
          <div class="stage-venue">${rink.name}</div>
          <div class="stage-rival">vs ${rival.name}</div>
          <div class="stage-quote">${rival.title} · ${ICE_CONDITIONS[rink.iceCondition].name}</div>
          <button type="button" class="stage-play-btn" data-stage="${idx}">
            ${isCleared ? 'REPLAY STAGE' : 'PLAY STAGE'}
          </button>
        </div>`;
      }).join('');
    }

    // 8 Last-Stone Hammer Puzzles grid
    const solvedCount = Object.keys(solved).length;
    if (this.el.puzzleSummary) {
      this.el.puzzleSummary.textContent = `CLEARED: ${solvedCount} / ${PUZZLES.length}`;
    }
    if (this.el.puzzleGrid) {
      this.el.puzzleGrid.innerHTML = PUZZLES.map((pz) => {
        const rink = getRinkById(pz.rinkId);
        const stars = solved[pz.id] || 0;
        const starStr = stars > 0 ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : 'PLAY →';
        return `<button type="button" class="puzzle-card ${stars > 0 ? 'is-solved' : ''}" data-puzzle="${pz.id}">
          <div class="pz-top">
            <span>PUZZLE #${pz.num}</span>
            <span class="pz-goal">SCORE +${pz.goalPoints}</span>
          </div>
          <div class="pz-title">${pz.title}</div>
          <div class="pz-desc">${pz.summary}</div>
          <div class="pz-foot">
            <span>${rink.shortName}</span>
            <span class="pz-stars">${starStr}</span>
          </div>
        </button>`;
      }).join('');
    }
  }

  /** Sync every top-bar tile, stone rack, bottom deck readout, Skip Advisor, and overlay to live state. */
  sync(state) {
    const { match, aim, phase, puzzle, rink } = state;
    const iceCond = ICE_CONDITIONS[state.iceCondition] ?? ICE_CONDITIONS.club;

    // 1. Left Crest: Rink Pill, End / Puzzle Badge, Hammer Badge
    if (this.el.rinkPill) {
      this.el.rinkPill.textContent = rink?.shortName || 'GLASSHOUSE';
    }
    if (this.el.endBadge) {
      if (puzzle) {
        this.el.endBadge.textContent = `PUZZLE ${puzzle.num} / ${PUZZLES.length}`;
      } else if (match.isExtraEnd) {
        this.el.endBadge.textContent = `EXTRA END ${match.end}`;
      } else {
        this.el.endBadge.textContent = `END ${match.end} OF ${match.totalEnds}`;
      }
    }
    if (this.el.hammerBadge) {
      if (puzzle) {
        this.el.hammerBadge.textContent = `⚒ GOAL: SCORE +${puzzle.goalPoints}`;
        this.el.hammerBadge.dataset.team = 'puzzle';
      } else {
        this.el.hammerBadge.textContent = `⚒ HAMMER: ${TEAMS[match.hammer].name}`;
        this.el.hammerBadge.dataset.team = match.hammer;
      }
    }

    // 2. Center Scoreboard: Flip-Tile End-by-End Scorecard OR Puzzle Objective Banner
    if (this.el.scoreGrid) {
      if (puzzle) {
        this.el.scoreGrid.innerHTML = `<div class="puzzle-bar">
          <div class="puzzle-bar-main">
            <div class="puzzle-bar-title">LAST-STONE CHALLENGE #${puzzle.num} · ${puzzle.title.toUpperCase()}</div>
            <div class="puzzle-bar-sub">${puzzle.summary}</div>
          </div>
          <div class="puzzle-bar-goal">TARGET: CRIMSON +${puzzle.goalPoints}</div>
        </div>`;
      } else {
        const cols = Math.max(match.totalEnds, match.end);
        const cells = [];
        let headHtml = '<div class="sg-cell sg-team-hdr">CLUB</div>';
        for (let e = 1; e <= cols; e++) {
          const cur = e === match.end && phase !== 'MATCH_OVER' ? ' is-current' : '';
          headHtml += `<div class="sg-cell sg-end-hdr${cur}">${e > match.totalEnds ? 'EE' : e}</div>`;
        }
        headHtml += '<div class="sg-cell sg-tot-hdr">TOT</div>';
        cells.push(`<div class="sg-row sg-head">${headHtml}</div>`);

        for (const teamKey of ['red', 'yellow']) {
          const isHammer = match.hammer === teamKey;
          const isActive = match.currentTurn === teamKey && (phase === 'AIM' || phase === 'DELIVER');
          const dotCls = teamKey === 'red' ? 'dot-red' : 'dot-yellow';
          const hammerHtml = isHammer ? '<span class="hammer-pill" title="Hammer (Last Rock)">⚒</span>' : '';
          let rowHtml = `<div class="sg-cell sg-team ${isActive ? 'is-turn' : ''}">
            <span class="team-dot ${dotCls}"></span>
            <span class="team-label">${TEAMS[teamKey].name}</span>
            ${hammerHtml}
          </div>`;

          for (let e = 1; e <= cols; e++) {
            const rec = match.endScores.find((r) => r.end === e);
            const val = rec ? rec[teamKey] : e === match.end ? '·' : '';
            const scored = rec && rec[teamKey] > 0 ? ' has-pts' : '';
            const cur = e === match.end && !rec ? ' is-current' : '';
            rowHtml += `<div class="sg-cell sg-val${scored}${cur}">${val}</div>`;
          }
          rowHtml += `<div class="sg-cell sg-total ${teamKey}">${match.score[teamKey]}</div>`;
          cells.push(`<div class="sg-row">${rowHtml}</div>`);
        }

        this.el.scoreGrid.style.setProperty('--end-cols', String(cols));
        this.el.scoreGrid.innerHTML = cells.join('');
      }
    }

    // 3. Remaining stone racks
    this.renderStoneRack(this.el.redRacks, 'red', match.stonesLeft.red, puzzle ? 1 : match.stonesPerTeam);
    this.renderStoneRack(this.el.yellowRacks, 'yellow', match.stonesLeft.yellow, puzzle ? 1 : match.stonesPerTeam);

    // 4. Right toolbar buttons
    if (this.el.btnCamera) {
      const isHouse = state.cameraMode === 'house';
      this.el.btnCamera.textContent = isHouse ? 'HOUSE [C]' : 'CAM [C]';
      this.el.btnCamera.classList.toggle('is-active', isHouse);
    }
    if (this.el.btnReplay) {
      this.el.btnReplay.disabled = !state.hasReplay && !state.replayActive;
      this.el.btnReplay.classList.toggle('is-active', Boolean(state.replayActive));
      this.el.btnReplay.textContent = state.replayActive ? 'STOP [V]' : 'REPLAY [V]';
    }
    if (this.el.btnMute) {
      this.el.btnMute.textContent = state.muted ? 'SFX OFF' : 'SFX [M]';
      this.el.btnMute.classList.toggle('is-muted', Boolean(state.muted));
    }

    // 5. Floating Skip's Two-Plan Tactical Advisor (AIM phase only!)
    this.syncSkipAdvisor(state);

    // 6. Weight & Hog-to-Hog Split Clock readout
    const pct = Math.round(aim.weight * 100);
    if (this.el.weightSlider) this.el.weightSlider.value = String(pct);
    if (this.el.weightFill) this.el.weightFill.style.width = `${pct}%`;
    const nearestZone = WEIGHT_ZONES.reduce((best, z) =>
      Math.abs(z.weight - aim.weight) < Math.abs(best.weight - aim.weight) ? z : best,
    );
    const splitSec = estimateHogSplitSec(aim.weight, iceCond.muMult);
    if (this.el.weightReadout) {
      this.el.weightReadout.textContent = `${nearestZone.label} · ${pct}% · ${splitSec.toFixed(1)}s SPLIT`;
    }
    if (this.el.presetRow) {
      for (const btn of this.el.presetRow.querySelectorAll('button[data-weight]')) {
        const w = Number(btn.dataset.weight);
        btn.classList.toggle('active', Math.abs(w - aim.weight) < 0.055);
      }
    }

    // 7. Handle turn toggle
    this.el.btnOutTurn?.classList.toggle('active', aim.turn < 0);
    this.el.btnInTurn?.classList.toggle('active', aim.turn >= 0);

    // 8. Directional sweep console
    const stamPct = Math.round(state.sweepStamina);
    if (this.el.staminaFill) this.el.staminaFill.style.width = `${stamPct}%`;
    if (this.el.staminaVal) this.el.staminaVal.textContent = `${stamPct}%`;

    const canSweep = phase === 'DELIVER' && state.isHumanControlling && state.activeStone && !state.activeStone.hitAny;
    if (this.el.btnCarrySweep) {
      this.el.btnCarrySweep.disabled = !canSweep;
      this.el.btnCarrySweep.classList.toggle('sweeping', Boolean(canSweep && state.sweepIntensity > 0.08 && state.sweepMode === 'carry'));
    }
    if (this.el.btnCarveSweep) {
      this.el.btnCarveSweep.disabled = !canSweep;
      this.el.btnCarveSweep.classList.toggle('sweeping', Boolean(canSweep && state.sweepIntensity > 0.08 && state.sweepMode === 'carve'));
    }

    // 9. Primary THROW / SWEEPING CTA button
    if (this.el.btnDeliver) {
      if (phase === 'AIM' && state.isHumanControlling) {
        this.el.btnDeliver.disabled = false;
        this.el.btnDeliver.innerHTML = `THROW ${TEAMS[match.currentTurn].name}<small>[ENTER]</small>`;
        this.el.btnDeliver.dataset.team = match.currentTurn;
      } else if (phase === 'REPLAY') {
        this.el.btnDeliver.disabled = true;
        this.el.btnDeliver.innerHTML = 'INSTANT REPLAY<small>1.25× SPEED</small>';
        this.el.btnDeliver.dataset.team = 'replay';
      } else if (phase === 'DELIVER') {
        this.el.btnDeliver.disabled = true;
        this.el.btnDeliver.innerHTML =
          state.sweepIntensity > 0.08
            ? `SWEEPING ICE!<small>${state.sweepMode === 'carve' ? 'CARVE CURL' : 'CARRY LINE'}</small>`
            : 'STONE IN PLAY<small>HOLD SPACE / SHIFT</small>';
        this.el.btnDeliver.dataset.team = match.currentTurn;
      } else if (phase === 'AI_THINK') {
        const rivalName = state.rival?.name?.split(' ')[0]?.toUpperCase() || 'AI SKIP';
        this.el.btnDeliver.disabled = true;
        this.el.btnDeliver.innerHTML = `${rivalName} AIMING<small>READING THE ICE…</small>`;
        this.el.btnDeliver.dataset.team = 'yellow';
      } else if (phase === 'PUZZLE_RESULT') {
        this.el.btnDeliver.disabled = true;
        this.el.btnDeliver.innerHTML = state.lastPuzzleResult?.solved ? 'PUZZLE CLEARED!<small>[SPACE] NEXT</small>' : 'TRY AGAIN<small>[R] RETRY</small>';
        this.el.btnDeliver.dataset.team = 'red';
      } else {
        this.el.btnDeliver.disabled = true;
        this.el.btnDeliver.innerHTML = phase === 'MATCH_OVER' ? 'MATCH FINAL<small>[ENTER] REMATCH</small>' : 'END COMPLETE<small>[SPACE] NEXT END</small>';
        this.el.btnDeliver.dataset.team = match.currentTurn;
      }
    }

    // 10. Overlays visibility
    if (this.el.titleOverlay) {
      if (phase === 'TITLE') {
        this.renderCircuitAndPuzzles(state.progress);
        this.el.titleOverlay.classList.remove('hidden');
      } else if (!state.menuOverlayOpen) {
        this.el.titleOverlay.classList.add('hidden');
      }
    }

    if (this.el.endOverlay) {
      const showCard = phase === 'END_SUMMARY' || phase === 'MATCH_OVER' || phase === 'PUZZLE_RESULT';
      this.el.endOverlay.classList.toggle('hidden', !showCard);
      if (showCard) {
        this.populateEndCard(state);
      }
    }
  }

  syncSkipAdvisor(state) {
    if (!this.el.skipAdvisor || !this.el.skipAdvisorCards) return;
    const plans = state.skipAdvice || [];
    const show = state.phase === 'AIM' && state.isHumanControlling && plans.length > 0 && !state.menuOverlayOpen;
    this.el.skipAdvisor.classList.toggle('hidden', !show);
    if (!show) return;

    // Shift gracefully below top-left minimap whenever House Zoom camera is active
    this.el.skipAdvisor.classList.toggle('below-minimap', state.cameraMode === 'house');

    const keys = ['Z', 'X'];
    this.el.skipAdvisorCards.innerHTML = plans
      .slice(0, 2)
      .map((plan, idx) => {
        const isSelected =
          Math.abs(state.aim.aimAngle - plan.aimAngle) < 0.004 &&
          Math.abs(state.aim.weight - plan.weight) < 0.015 &&
          state.aim.turn === plan.turn;
        const turnIcon = plan.turn >= 0 ? '↻' : '↺';
        return `<button type="button" class="advice-card ${isSelected ? 'selected' : ''}" data-idx="${idx}">
          <div class="advice-row-top">
            <span class="advice-key">[${keys[idx]}]</span>
            <span class="advice-name">${plan.label}</span>
          </div>
          <div class="advice-row-meta">
            <span class="advice-outcome">${plan.outcomeText}</span>
            <span>${turnIcon} ${Math.round(plan.weight * 100)}%</span>
            <span class="advice-conf">${plan.confidence}/10</span>
          </div>
        </button>`;
      })
      .join('');
  }

  renderStoneRack(container, team, left, total) {
    if (!container) return;
    const cap = Math.max(1, total);
    let html = '';
    for (let i = 0; i < cap; i++) {
      html += `<span class="rack-stone ${team}${i < left ? ' ready' : ' spent'}"></span>`;
    }
    container.innerHTML = html;
  }

  populateEndCard(state) {
    const badgeEl = document.getElementById('end-card-badge');
    const titleEl = document.getElementById('end-overlay-title');
    const subEl = document.getElementById('end-overlay-sub');
    const shelfEl = document.getElementById('end-trophy-shelf');
    const bodyEl = document.getElementById('end-overlay-body');

    const btnNextEnd = document.getElementById('btn-next-end');
    const btnNextCircuit = document.getElementById('btn-next-circuit');
    const btnRematch = document.getElementById('btn-rematch');
    const btnRetryPuzzle = document.getElementById('btn-retry-puzzle');
    const btnNextPuzzle = document.getElementById('btn-next-puzzle');
    const btnReplay = document.getElementById('btn-end-replay');

    // Hide all conditional primary action buttons first
    [btnNextEnd, btnNextCircuit, btnRematch, btnRetryPuzzle, btnNextPuzzle].forEach((b) => b?.classList.add('hidden'));
    shelfEl?.classList.add('hidden');
    if (btnReplay) btnReplay.disabled = !state.hasReplay;

    // A. Puzzle Result Card
    if (state.phase === 'PUZZLE_RESULT' && state.lastPuzzleResult) {
      const res = state.lastPuzzleResult;
      const pz = res.puzzle;
      badgeEl.textContent = res.solved
        ? `PUZZLE #${pz.num} CLEARED · ${'★'.repeat(res.stars)}`
        : `PUZZLE #${pz.num} · GOAL NOT MET`;
      titleEl.textContent = res.solved ? `${pz.title.toUpperCase()} — SOLVED!` : 'SHORT OF THE GOAL';
      subEl.textContent = res.solved
        ? `Crimson scored +${res.redPts} (Goal +${pz.goalPoints}) on ${state.rink.name}.`
        : `Crimson scored +${res.redPts}, needed +${pz.goalPoints}. Tip: ${pz.tip}`;

      this.renderMeasurements(bodyEl, res.house.measurements, res.house.countingIds);
      btnRetryPuzzle?.classList.remove('hidden');
      if (res.solved && pz.num < PUZZLES.length) {
        btnNextPuzzle?.classList.remove('hidden');
      }
      return;
    }

    // B. End Summary & Match Victory Card
    const { match, lastEndSummary, rink } = state;
    if (!lastEndSummary) return;
    const rec = lastEndSummary.endRecord;
    const isMatchOver = state.phase === 'MATCH_OVER';

    if (isMatchOver) {
      const winTeam = TEAMS[match.winner];
      const cleared = state.progress?.circuitCleared ?? [];
      const allCleared = cleared.length >= RINKS.length;
      badgeEl.textContent = allCleared
        ? `🏆 4-RINK CIRCUIT CHAMPION · ${rink.shortName}`
        : `${rink.name.toUpperCase()} · BONSPIEL FINAL`;
      titleEl.textContent = `${winTeam.name} WINS · ${match.score.red} – ${match.score.yellow}`;
      subEl.textContent =
        match.winner === 'red'
          ? `Defeated ${match.mode === 'ai' ? state.rival.name : 'Highland Ochre'} · End ${rec.end} clinched +${rec.points}`
          : `${match.mode === 'ai' ? state.rival.name : 'Highland Ochre'} takes the bonspiel at ${rink.name}`;

      // Show 4-Rink Circuit Trophy Shelf on Victory / Match Over
      if (shelfEl && (state.circuitActive || cleared.length > 0)) {
        shelfEl.classList.remove('hidden');
        shelfEl.innerHTML = RINKS.map((r) => {
          const won = cleared.includes(r.id);
          return `<div class="trophy-item ${won ? 'won' : ''}">
            <span class="trophy-cup">${won ? '🏆' : '◇'}</span>
            <span>${r.shortName}</span>
          </div>`;
        }).join('');
      }

      const hasNextStage = state.circuitActive && match.winner === 'red' && cleared.length < RINKS.length;
      if (hasNextStage) btnNextCircuit?.classList.remove('hidden');
      btnRematch?.classList.remove('hidden');
    } else if (rec.blank) {
      badgeEl.textContent = `${rink.shortName} · END ${rec.end} COMPLETE`;
      titleEl.textContent = `END ${rec.end} · BLANK END (0–0)`;
      subEl.textContent = `${TEAMS[lastEndSummary.nextHammer].name} retains Hammer for End ${rec.end + 1}`;
      btnNextEnd?.classList.remove('hidden');
    } else {
      const scorer = TEAMS[rec.scoringTeam];
      const stole = rec.scoringTeam !== rec.hammer;
      badgeEl.textContent = `${rink.shortName} · END ${rec.end} MEASURED`;
      titleEl.textContent = `END ${rec.end} · ${scorer.name} ${stole ? 'STEALS' : 'SCORES'} +${rec.points}`;
      subEl.textContent = lastEndSummary.nextIsExtra
        ? `Tied ${match.score.red}–${match.score.yellow} · Sudden-Death Extra End next!`
        : `Score: CRIMSON ${match.score.red} – ${match.score.yellow} OCHRE · Hammer → ${TEAMS[lastEndSummary.nextHammer].name}`;
      btnNextEnd?.classList.remove('hidden');
    }

    this.renderMeasurements(bodyEl, rec.measurements || [], rec.countingIds || []);
  }

  renderMeasurements(container, measurements, countingIds) {
    if (!container) return;
    const topMeas = (measurements || []).slice(0, 4);
    if (topMeas.length === 0) {
      container.innerHTML = '<div class="meas-empty">No stones resting inside the 12-foot house.</div>';
      return;
    }
    container.innerHTML = topMeas
      .map((m, idx) => {
        const counted = countingIds.includes(m.id);
        return `<div class="meas-row ${counted ? 'counted' : ''}">
          <span class="meas-rank">#${idx + 1}</span>
          <span class="team-dot ${m.team === 'red' ? 'dot-red' : 'dot-yellow'}"></span>
          <span class="meas-team">${TEAMS[m.team].short}</span>
          <span class="meas-dist">${m.cm} cm from pin</span>
          <span class="meas-tag">${counted ? `+${idx + 1}` : 'OUT'}</span>
        </div>`;
      })
      .join('');
  }
}
