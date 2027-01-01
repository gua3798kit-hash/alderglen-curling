// Club hang-board scoreboard, bottom delivery console, toast notices, and end/match overlays.

import { TEAMS, WEIGHT_ZONES, MATCH_PRESETS, AI_LEVELS, ICE_CONDITIONS } from './config.js';
import { weightToSpeed } from './physics.js';

export class RinkHud {
  constructor(handlers) {
    this.handlers = handlers;
    this.el = {
      endBadge: document.getElementById('end-badge'),
      hammerBadge: document.getElementById('hammer-badge'),
      scoreGrid: document.getElementById('score-grid'),
      redScoreTotal: document.getElementById('red-total'),
      yellowScoreTotal: document.getElementById('yellow-total'),
      redHammerPin: document.getElementById('red-hammer-pin'),
      yellowHammerPin: document.getElementById('yellow-hammer-pin'),
      redRacks: document.getElementById('red-racks'),
      yellowRacks: document.getElementById('yellow-racks'),

      modeBtn: document.getElementById('btn-mode'),
      iceBtn: document.getElementById('btn-ice'),
      muteBtn: document.getElementById('btn-mute'),
      helpBtn: document.getElementById('btn-help'),
      newMatchBtn: document.getElementById('btn-new-match'),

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
    };

    this.bindControls();
  }

  bindControls() {
    // Weight preset buttons (Guard / Top 12 / Button / Takeout / Peel)
    if (this.el.presetRow) {
      this.el.presetRow.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-weight]');
        if (!btn) return;
        this.handlers.onSetWeight(Number(btn.dataset.weight));
      });
    }

    if (this.el.weightSlider) {
      this.el.weightSlider.addEventListener('input', (e) => {
        this.handlers.onSetWeight(Number(e.target.value) / 100);
      });
    }

    this.el.btnOutTurn?.addEventListener('click', () => this.handlers.onSetTurn(-1));
    this.el.btnInTurn?.addEventListener('click', () => this.handlers.onSetTurn(1));
    this.el.btnDeliver?.addEventListener('click', () => this.handlers.onDeliver());

    // Hold-to-sweep buttons (Carry vs Carve)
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

    // Top bar settings toggles
    this.el.modeBtn?.addEventListener('click', () => this.handlers.onCycleMode());
    this.el.iceBtn?.addEventListener('click', () => this.handlers.onCycleIce());
    this.el.muteBtn?.addEventListener('click', () => this.handlers.onToggleMute());
    this.el.helpBtn?.addEventListener('click', () => this.toggleHelp());
    this.el.newMatchBtn?.addEventListener('click', () => this.handlers.onShowTitle());

    // Title screen preset/mode selectors & Start Play button
    document.getElementById('btn-start-match')?.addEventListener('click', () => {
      const preset = document.querySelector('input[name="preset"]:checked')?.value || 'club';
      const mode = document.querySelector('input[name="playmode"]:checked')?.value || 'ai';
      const ai = document.querySelector('input[name="ailevel"]:checked')?.value || 'provincial';
      const ice = document.querySelector('input[name="icesurf"]:checked')?.value || 'club';
      this.handlers.onStartMatch({ preset, mode, ai, ice });
    });

    document.getElementById('btn-close-help')?.addEventListener('click', () => this.toggleHelp(false));
    document.getElementById('btn-next-end')?.addEventListener('click', () => this.handlers.onAdvanceEnd());
    document.getElementById('btn-rematch')?.addEventListener('click', () => this.handlers.onRematch());
  }

  toggleHelp(force) {
    if (!this.el.helpOverlay) return;
    const show = force === undefined ? this.el.helpOverlay.classList.contains('hidden') : force;
    this.el.helpOverlay.classList.toggle('hidden', !show);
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

  /** Sync every scoreboard tile, stone rack, weight zone, and overlay to current game state. */
  sync(state) {
    const { match, aim, phase } = state;

    // 1. End & Hammer badges
    const endLabel = match.isExtraEnd ? `EXTRA END ${match.end}` : `END ${match.end} / ${match.totalEnds}`;
    if (this.el.endBadge) this.el.endBadge.textContent = endLabel;
    if (this.el.hammerBadge) {
      this.el.hammerBadge.textContent = `HAMMER: ${TEAMS[match.hammer].name}`;
      this.el.hammerBadge.dataset.team = match.hammer;
    }

    // 2. End-by-end vintage hang-board columns
    const cols = Math.max(match.totalEnds, match.end);
    if (this.el.scoreGrid) {
      const cells = [];
      // Header row
      let headHtml = '<div class="sg-cell sg-team-hdr">CLUB</div>';
      for (let e = 1; e <= cols; e++) {
        const cur = e === match.end ? ' is-current' : '';
        headHtml += `<div class="sg-cell sg-end-hdr${cur}">${e > match.totalEnds ? 'EE' : e}</div>`;
      }
      headHtml += '<div class="sg-cell sg-tot-hdr">TOT</div>';
      cells.push(`<div class="sg-row sg-head">${headHtml}</div>`);

      // Red & Yellow rows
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
          const cur = e === match.end ? ' is-current' : '';
          rowHtml += `<div class="sg-cell sg-val${scored}${cur}">${val}</div>`;
        }
        rowHtml += `<div class="sg-cell sg-total ${teamKey}">${match.score[teamKey]}</div>`;
        cells.push(`<div class="sg-row">${rowHtml}</div>`);
      }

      this.el.scoreGrid.style.setProperty('--end-cols', String(cols));
      this.el.scoreGrid.innerHTML = cells.join('');
    }

    // 3. Remaining stone rack indicators in top bar
    this.renderStoneRack(this.el.redRacks, 'red', match.stonesLeft.red, match.stonesPerTeam);
    this.renderStoneRack(this.el.yellowRacks, 'yellow', match.stonesLeft.yellow, match.stonesPerTeam);

    // 4. Settings bar labels
    if (this.el.modeBtn) {
      this.el.modeBtn.textContent =
        match.mode === 'ai' ? `VS ${AI_LEVELS[match.aiLevel].name.toUpperCase()}` : '2P LOCAL';
    }
    if (this.el.iceBtn) {
      this.el.iceBtn.textContent = ICE_CONDITIONS[state.iceCondition].name.toUpperCase();
    }
    if (this.el.muteBtn) {
      this.el.muteBtn.textContent = state.muted ? 'SFX OFF' : 'SFX ON';
      this.el.muteBtn.classList.toggle('is-muted', state.muted);
    }

    // 5. Weight gauge & active zone pill
    const pct = Math.round(aim.weight * 100);
    if (this.el.weightSlider) this.el.weightSlider.value = String(pct);
    if (this.el.weightFill) this.el.weightFill.style.width = `${pct}%`;
    const nearestZone = WEIGHT_ZONES.reduce((best, z) =>
      Math.abs(z.weight - aim.weight) < Math.abs(best.weight - aim.weight) ? z : best,
    );
    if (this.el.weightReadout) {
      this.el.weightReadout.textContent = `${nearestZone.label} · ${pct}% (${weightToSpeed(aim.weight).toFixed(1)} m/s)`;
    }

    if (this.el.presetRow) {
      for (const btn of this.el.presetRow.querySelectorAll('button[data-weight]')) {
        const w = Number(btn.dataset.weight);
        btn.classList.toggle('active', Math.abs(w - aim.weight) < 0.055);
      }
    }

    // 6. Spin handle turn buttons
    this.el.btnOutTurn?.classList.toggle('active', aim.turn < 0);
    this.el.btnInTurn?.classList.toggle('active', aim.turn >= 0);

    // 7. Sweep stamina & active mode feedback
    const stamPct = Math.round(state.sweepStamina);
    if (this.el.staminaFill) this.el.staminaFill.style.width = `${stamPct}%`;
    if (this.el.staminaVal) this.el.staminaVal.textContent = `${stamPct}%`;

    const canSweep = phase === 'DELIVER' && state.isHumanControlling && state.activeStone && !state.activeStone.hitAny;
    if (this.el.btnCarrySweep) {
      this.el.btnCarrySweep.disabled = !canSweep;
      this.el.btnCarrySweep.classList.toggle('sweeping', canSweep && state.sweepIntensity > 0.08 && state.sweepMode === 'carry');
    }
    if (this.el.btnCarveSweep) {
      this.el.btnCarveSweep.disabled = !canSweep;
      this.el.btnCarveSweep.classList.toggle('sweeping', canSweep && state.sweepIntensity > 0.08 && state.sweepMode === 'carve');
    }

    // 8. Main Deliver / Status button
    if (this.el.btnDeliver) {
      if (phase === 'AIM' && state.isHumanControlling) {
        this.el.btnDeliver.disabled = false;
        this.el.btnDeliver.textContent = `THROW ${TEAMS[match.currentTurn].name} [ENTER]`;
        this.el.btnDeliver.dataset.team = match.currentTurn;
      } else if (phase === 'DELIVER') {
        this.el.btnDeliver.disabled = true;
        this.el.btnDeliver.textContent = state.sweepIntensity > 0.08 ? 'SWEEPING ICE!' : 'STONE IN PLAY';
        this.el.btnDeliver.dataset.team = match.currentTurn;
      } else if (phase === 'AI_THINK') {
        this.el.btnDeliver.disabled = true;
        this.el.btnDeliver.textContent = 'AI SKIP PLANNING…';
        this.el.btnDeliver.dataset.team = 'yellow';
      } else {
        this.el.btnDeliver.disabled = true;
        this.el.btnDeliver.textContent = phase === 'MATCH_OVER' ? 'MATCH COMPLETE' : 'END COMPLETE';
        this.el.btnDeliver.dataset.team = match.currentTurn;
      }
    }

    // 9. Overlays visibility
    if (this.el.titleOverlay) {
      this.el.titleOverlay.classList.toggle('hidden', phase !== 'TITLE');
    }
    if (this.el.endOverlay) {
      const showEnd = phase === 'END_SUMMARY' || phase === 'MATCH_OVER';
      this.el.endOverlay.classList.toggle('hidden', !showEnd);
      if (showEnd && state.lastEndSummary) {
        this.populateEndSummary(state);
      }
    }
  }

  renderStoneRack(container, team, left, total) {
    if (!container) return;
    let html = '';
    for (let i = 0; i < total; i++) {
      html += `<span class="rack-stone ${team}${i < left ? ' ready' : ' spent'}"></span>`;
    }
    container.innerHTML = html;
  }

  populateEndSummary(state) {
    const { match, lastEndSummary } = state;
    const rec = lastEndSummary.endRecord;
    const isMatchOver = state.phase === 'MATCH_OVER';

    const titleEl = document.getElementById('end-overlay-title');
    const subEl = document.getElementById('end-overlay-sub');
    const bodyEl = document.getElementById('end-overlay-body');
    const nextBtn = document.getElementById('btn-next-end');
    const rematchBtn = document.getElementById('btn-rematch');

    if (isMatchOver) {
      const winTeam = TEAMS[match.winner];
      titleEl.textContent = `${winTeam.name} WINS · ${match.score.red} – ${match.score.yellow}`;
      subEl.textContent = `${winTeam.club} takes the Alderglen Pavilion Bonspiel`;
    } else if (rec.blank) {
      titleEl.textContent = `END ${rec.end} · BLANK END (0–0)`;
      subEl.textContent = `${TEAMS[lastEndSummary.nextHammer].name} retains Hammer for End ${rec.end + 1}`;
    } else {
      const scorer = TEAMS[rec.scoringTeam];
      const stole = rec.scoringTeam !== rec.hammer;
      titleEl.textContent = `END ${rec.end} · ${scorer.name} ${stole ? 'STEALS' : 'SCORES'} +${rec.points}`;
      subEl.textContent = lastEndSummary.nextIsExtra
        ? `Match tied ${match.score.red}–${match.score.yellow} · Sudden-Death Extra End next!`
        : `Total: RED ${match.score.red} – ${match.score.yellow} YELLOW · Hammer → ${TEAMS[lastEndSummary.nextHammer].name}`;
    }

    // Caliper distance readout of top stones in the house
    const topMeas = (rec.measurements || []).slice(0, 4);
    if (topMeas.length === 0) {
      bodyEl.innerHTML = '<div class="meas-empty">No stones resting inside the 12-foot house.</div>';
    } else {
      bodyEl.innerHTML = topMeas
        .map((m, idx) => {
          const counted = rec.countingIds.includes(m.id);
          return `<div class="meas-row ${counted ? 'counted' : ''}">
            <span class="meas-rank">#${idx + 1}</span>
            <span class="team-dot ${m.team === 'red' ? 'dot-red' : 'dot-yellow'}"></span>
            <span class="meas-team">${TEAMS[m.team].name}</span>
            <span class="meas-dist">${m.cm} cm from pin</span>
            <span class="meas-tag">${counted ? '+1 PT' : 'OUT'}</span>
          </div>`;
        })
        .join('');
    }

    nextBtn.classList.toggle('hidden', isMatchOver);
    rematchBtn.classList.toggle('hidden', !isMatchOver);
  }
}
