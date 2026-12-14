import {
  APP_STATES,
  PERSONALIZATION,
  SNOW_TIMELINE,
} from '../config.js';

/**
 * Manages:
 * - Main TREE Playfair Display title, subtitle & bottom click-to-unwrap invite
 * - SNOW top-left Cormorant Garamond italic reveal after 2.0s (with thin rule & subline)
 * - Switching cleanly between right-corner main controls and bottom-left SNOW controls
 */
export class StoryOverlay {
  constructor() {
    this.headerEl = document.getElementById('hud-header');
    this.titleEl = document.getElementById('hud-title');
    this.subtitleEl = document.getElementById('hud-subtitle');

    this.clickHintEl = document.getElementById('tree-click-hint');
    this.clickHintTextEl = document.getElementById('tree-click-hint-text');

    this.storyContainerEl = document.getElementById('story-container');
    this.storyQuoteEl = document.getElementById('story-quote');
    this.storySublineEl = document.getElementById('story-subline');

    this.mainControlsEl = document.getElementById('main-controls');
    this.snowControlsEl = document.getElementById('snow-controls');
    this.handWidgetEl = document.getElementById('hand-widget');

    this.hasTriggeredReveal = false;
    this.currentState = APP_STATES.TREE;

    this._initContent();
    this.onStateChange(APP_STATES.TREE);
  }

  _initContent() {
    if (this.titleEl) {
      this.titleEl.textContent = PERSONALIZATION.title;
    }
    if (this.subtitleEl) {
      this.subtitleEl.textContent = PERSONALIZATION.subtitle;
    }
    if (this.clickHintTextEl) {
      this._updateHintForInputType();
      if (typeof window !== 'undefined' && window.matchMedia) {
        const mq = window.matchMedia('(pointer: coarse)');
        if (mq.addEventListener) {
          mq.addEventListener('change', () => this._updateHintForInputType());
        }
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

  _updateHintForInputType() {
    if (!this.clickHintTextEl) return;
    const isTouch =
      typeof window !== 'undefined' &&
      ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
        'ontouchstart' in window ||
        (navigator && navigator.maxTouchPoints > 0));
    const baseHint = PERSONALIZATION.clickHint || 'Click the tree to unwrap the magic';
    this.clickHintTextEl.textContent = isTouch
      ? baseHint.replace(/^Click\b/i, 'Tap')
      : baseHint;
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

    if (this.mainControlsEl) {
      this.mainControlsEl.hidden = isSnow;
    }
    if (this.snowControlsEl) {
      this.snowControlsEl.hidden = !isSnow;
    }
    if (this.handWidgetEl) {
      this.handWidgetEl.classList.toggle('is-snow-layout', isSnow);
    }

    if (!isSnow) {
      this._resetStoryReveal();
    }
  }

  _resetStoryReveal() {
    this.hasTriggeredReveal = false;
    if (this.storyContainerEl) {
      this.storyContainerEl.classList.remove('is-visible');
    }
  }

  _triggerStoryReveal() {
    this.hasTriggeredReveal = true;
    if (this.storyContainerEl) {
      this.storyContainerEl.classList.add('is-visible');
    }
  }

  update(state, snowTime) {
    if (
      state === APP_STATES.SNOW &&
      !this.hasTriggeredReveal &&
      snowTime >= SNOW_TIMELINE.messageDelaySeconds
    ) {
      this._triggerStoryReveal();
    }
  }
}
