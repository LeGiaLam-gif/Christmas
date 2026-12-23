import { APP_STATES, PERSONALIZATION } from '../config.js';

/**
 * Manages all HUD copy & interactive story-flow buttons strictly from config.js:
 * - TREE: Playfair Display title, subtitle & bottom unwrap hint button
 * - EXPLODE (after viewedCount >= 1): 0.8s smooth fade-in of "Continue to the final scene ✦" <button>
 * - PHOTO: subtle slender "Click anywhere to close" / "Tap anywhere to close" (opacity 0.5)
 * - SNOW (Stage 4: 2.2-3.0s): Cormorant Garamond quote + bottom-left controls ("↺" Xem lại từ đầu & camera)
 */
export class StoryOverlay {
  constructor() {
    this.headerEl = document.getElementById('hud-header');
    this.titleEl = document.getElementById('hud-title');
    this.subtitleEl = document.getElementById('hud-subtitle');

    this.clickHintEl = document.getElementById('tree-click-hint');
    this.clickHintTextEl = document.getElementById('tree-click-hint-text');

    this.continueBtnEl = document.getElementById('btn-continue-snow');
    this.continueBtnTextEl = document.getElementById('continue-snow-hint-text');

    this.photoCloseHintEl = document.getElementById('photo-close-hint');

    this.storyContainerEl = document.getElementById('story-container');
    this.storyQuoteEl = document.getElementById('story-quote');
    this.storySublineEl = document.getElementById('story-subline');

    this.mainControlsEl = document.getElementById('main-controls');
    this.snowControlsEl = document.getElementById('snow-controls');
    this.replayBtnEl = document.getElementById('btn-snow-back');
    this.handWidgetEl = document.getElementById('hand-widget');

    this.isTouchMode = this._detectTouchCapability();
    this.hasTriggeredReveal = false;
    this.isFrostHidden = false;
    this.currentState = APP_STATES.TREE;

    this._initContent();
    this.onStateChange(APP_STATES.TREE);
  }

  /**
   * Hides main TREE HUD (title, subtitle, unwrap hint, right controls) during FROST,
   * and triggers the smooth Beat 4 fade-in + 10px slide-up reveal when cleared.
   */
  setFrostHidden(hidden) {
    const next = Boolean(hidden);
    this.isFrostHidden = next;
    if (this.headerEl) {
      this.headerEl.classList.toggle('is-frost-hidden', next);
    }
    if (this.clickHintEl) {
      this.clickHintEl.classList.toggle('is-frost-hidden', next);
    }
    if (this.mainControlsEl) {
      this.mainControlsEl.classList.toggle('is-frost-hidden', next);
    }
  }

  _detectTouchCapability() {
    return (
      typeof window !== 'undefined' &&
      ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
        'ontouchstart' in window ||
        (navigator && navigator.maxTouchPoints > 0))
    );
  }

  setTouchMode(isTouch) {
    const next = Boolean(isTouch);
    if (next === this.isTouchMode) return;
    this.isTouchMode = next;
    this._updateInputAwareCopy();
  }

  _initContent() {
    if (this.titleEl) {
      this.titleEl.textContent = PERSONALIZATION.title;
    }
    if (this.subtitleEl) {
      this.subtitleEl.textContent = PERSONALIZATION.subtitle;
    }
    if (this.continueBtnTextEl) {
      this.continueBtnTextEl.textContent =
        PERSONALIZATION.continueFinalHint || 'Continue to the final scene';
    }
    if (this.replayBtnEl) {
      const label = PERSONALIZATION.replayLabel || 'Xem lại từ đầu';
      this.replayBtnEl.title = label;
      this.replayBtnEl.setAttribute('aria-label', label);
    }

    this._updateInputAwareCopy();

    if (typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(pointer: coarse)');
      if (mq.addEventListener) {
        mq.addEventListener('change', () => {
          this.isTouchMode = this._detectTouchCapability();
          this._updateInputAwareCopy();
        });
      }
    }

    if (this.storyQuoteEl) {
      this.storyQuoteEl.innerHTML = '';
      const lines = Array.isArray(PERSONALIZATION.storyLines)
        ? PERSONALIZATION.storyLines
        : [String(PERSONALIZATION.storyMessage || '')];
      for (const line of lines) {
        const span = document.createElement('span');
        span.className = 'story-line';
        span.textContent = line;
        this.storyQuoteEl.appendChild(span);
      }
    }

    if (this.storySublineEl) {
      this.storySublineEl.textContent = PERSONALIZATION.storySubline || 'MERRY CHRISTMAS';
    }
  }

  _updateInputAwareCopy() {
    if (this.clickHintTextEl) {
      const baseHint = PERSONALIZATION.clickHint || 'Click the tree to unwrap the magic';
      this.clickHintTextEl.textContent = this.isTouchMode
        ? baseHint.replace(/^Click\b/i, 'Tap')
        : baseHint;
    }

    if (this.continueBtnTextEl) {
      this.continueBtnTextEl.textContent = this.isTouchMode
        ? PERSONALIZATION.continueFinalHintTouch ||
          PERSONALIZATION.continueFinalHint ||
          'Swipe right or tap for final scene'
        : PERSONALIZATION.continueFinalHint || 'Continue to the final scene';
    }

    if (this.photoCloseHintEl) {
      this.photoCloseHintEl.textContent = this.isTouchMode
        ? PERSONALIZATION.photoCloseHintTouch || 'Tap anywhere to close'
        : PERSONALIZATION.photoCloseHint || 'Click anywhere to close';
    }
  }

  onStateChange(nextState) {
    this.currentState = nextState;
    const isSnow = nextState === APP_STATES.SNOW;
    const isTree = nextState === APP_STATES.TREE;
    const isPhoto = nextState === APP_STATES.PHOTO;

    if (this.headerEl) {
      this.headerEl.classList.toggle('is-hidden', isSnow);
      this.headerEl.classList.toggle('is-subtle', isPhoto);
    }

    if (this.clickHintEl) {
      this.clickHintEl.classList.toggle('is-hidden', !isTree);
    }

    // Hide continue button immediately whenever leaving EXPLODE or starting transition
    if (this.continueBtnEl) {
      this.continueBtnEl.classList.add('is-hidden');
    }

    // Old bottom PHOTO close hint stays hidden because PolaroidCardOverlay displays its own integrated hint & bar
    if (this.photoCloseHintEl) {
      this.photoCloseHintEl.classList.add('is-hidden');
    }

    if (this.mainControlsEl) {
      this.mainControlsEl.hidden = isSnow;
    }

    if (this.handWidgetEl) {
      this.handWidgetEl.classList.toggle('is-snow-layout', isSnow);
    }

    if (!isSnow) {
      this._resetStoryReveal();
    } else if (this.snowControlsEl) {
      // Wait for Stage 4 (2.2-3.0s) before fading in the 2 bottom-left SNOW buttons
      this.snowControlsEl.classList.add('is-hidden');
    }
  }

  _resetStoryReveal() {
    this.hasTriggeredReveal = false;
    if (this.storyContainerEl) {
      this.storyContainerEl.classList.remove('is-visible');
    }
    if (this.snowControlsEl) {
      this.snowControlsEl.classList.add('is-hidden');
    }
  }

  _triggerStoryReveal() {
    this.hasTriggeredReveal = true;
    // Page 4 calligraphy is now written 100% by WebGL particles (SnowStoryParticles) — keep DOM quote hidden!
    if (this.storyContainerEl) {
      this.storyContainerEl.classList.remove('is-visible');
    }
    if (this.snowControlsEl) {
      this.snowControlsEl.classList.remove('is-hidden');
    }
  }

  update(stateMachine) {
    const state = stateMachine.state;
    const locked = stateMachine.isTransitioning || stateMachine.isFrostLocked;

    // Opening TREE button hides softly while transitioning out or during FROST, shows cleanly when settled in TREE
    if (this.clickHintEl) {
      this.clickHintEl.classList.toggle('is-hidden', state !== APP_STATES.TREE || locked);
    }

    // EXPLODE continue button fades in over 0.8s ONLY after viewing >= 1 photo and settling back in EXPLODE
    if (this.continueBtnEl) {
      const showContinue = stateMachine.canContinueToSnow;
      this.continueBtnEl.classList.toggle('is-hidden', !showContinue);
    }

    if (this.photoCloseHintEl) {
      this.photoCloseHintEl.classList.add('is-hidden');
    }

    // SNOW Stage 4 (2.2-3.0s): fade in editorial quote + 2 bottom-left controls smoothly
    if (
      state === APP_STATES.SNOW &&
      !this.hasTriggeredReveal &&
      stateMachine.storyUiBlend > 0.02
    ) {
      this._triggerStoryReveal();
    }
  }
}
