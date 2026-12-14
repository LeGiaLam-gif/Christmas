import {
  APP_STATES,
  PERSONALIZATION,
  SNOW_TIMELINE,
} from '../config.js';

/**
 * Manages the top HUD title/subtitle, active state badge, and the
 * SNOW Story Blur-to-Sharp word-by-word typography reveal at 3.0s.
 */
export class StoryOverlay {
  constructor() {
    this.headerEl = document.getElementById('hud-header');
    this.titleEl = document.getElementById('hud-title');
    this.subtitleEl = document.getElementById('hud-subtitle');
    this.statePillEl = document.getElementById('state-pill');

    this.storyContainerEl = document.getElementById('story-container');
    this.storyQuoteEl = document.getElementById('story-quote');
    this.storySignatureEl = document.getElementById('story-signature');

    this.wordSpans = [];
    this.hasTriggeredReveal = false;

    this._initContent();
  }

  _initContent() {
    if (this.titleEl) {
      this.titleEl.textContent = PERSONALIZATION.title;
    }
    if (this.subtitleEl) {
      this.subtitleEl.textContent = `TO ${PERSONALIZATION.recipientName} \u2022 MERRY CHRISTMAS ${PERSONALIZATION.year}`;
    }

    if (this.storyQuoteEl) {
      this.storyQuoteEl.innerHTML = '';
      const words = PERSONALIZATION.storyMessage.split(' ');
      this.wordSpans = words.map((word, idx) => {
        const span = document.createElement('span');
        span.className = 'story-word';
        span.textContent = word;
        span.style.animationDelay = `${idx * SNOW_TIMELINE.wordDelaySeconds}s`;
        this.storyQuoteEl.appendChild(span);
        return span;
      });
    }

    if (this.storySignatureEl) {
      this.storySignatureEl.textContent = PERSONALIZATION.senderSignature;
      const totalWordDelay =
        this.wordSpans.length * SNOW_TIMELINE.wordDelaySeconds +
        SNOW_TIMELINE.signatureExtraDelay;
      this.storySignatureEl.style.animationDelay = `${totalWordDelay}s`;
    }
  }

  onStateChange(nextState) {
    if (this.statePillEl) {
      this.statePillEl.textContent = nextState;
    }

    if (this.headerEl) {
      this.headerEl.classList.toggle(
        'is-subtle',
        nextState === APP_STATES.SNOW || nextState === APP_STATES.PHOTO
      );
    }

    if (nextState !== APP_STATES.SNOW) {
      this._resetStoryReveal();
    }
  }

  _resetStoryReveal() {
    this.hasTriggeredReveal = false;
    if (this.storyContainerEl) {
      this.storyContainerEl.classList.remove('is-visible');
    }
    for (const span of this.wordSpans) {
      span.classList.remove('is-revealed');
    }
    if (this.storySignatureEl) {
      this.storySignatureEl.classList.remove('is-revealed');
    }
  }

  _triggerStoryReveal() {
    this.hasTriggeredReveal = true;
    if (this.storyContainerEl) {
      this.storyContainerEl.classList.add('is-visible');
    }
    for (const span of this.wordSpans) {
      span.classList.add('is-revealed');
    }
    if (this.storySignatureEl) {
      this.storySignatureEl.classList.add('is-revealed');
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
