/* One scroll loop for everything below the opening story.

   A section registers an element and gets back a number between 0 and 1,
   written to a CSS custom property (plus optional eased scroll velocity
   in -1..1). The stylesheet turns those numbers into GPU-composited motion
   (transform and opacity only). Kept cheap on purpose:

   - a single scroll listener and a single requestAnimationFrame for the page,
   - only elements near the viewport are measured (IntersectionObserver),
   - all measures first, then all writes, and a write only when the value
     changed,
   - values ease towards the scroll position and stop completely at rest
     (0% CPU when idle).

   Without motion (reduced motion, or no IntersectionObserver) nothing is
   tracked and the stylesheet's defaults show every element in its final state. */

import { motionEnabled } from './landing.js';

const RATE = 12;          // how fast values catch up with the scroll, 1/s
const VEL_DECAY = 9;      // how fast scroll-velocity tilt settles back to 0
const SETTLED = 0.0012;

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/* 0 when the element's top reaches the bottom of the screen, 1 when its
   bottom leaves through the top. */
export const through = (rect, height) => clamp01((height - rect.top) / (rect.height + height));

/* 0 when the element's top is at `from` (fraction of the screen height from
   the top), 1 once it has risen to `to`. */
export const rising = (from, to) => (rect, height) => clamp01((from * height - rect.top) / ((from - to) * height));

/* 0 when the element's top reaches the bottom of the screen, 1 when the
   element is fully in (or fills the screen, if it is taller). */
export const arriving = (rect, height) => clamp01((height - rect.top) / Math.min(rect.height, height));

class Stage {
  #items = [];
  #velItems = [];
  #frame = 0;
  #last = 0;
  #lastY = 0;
  #velocity = 0;
  #targetVel = 0;
  #observer = null;
  #pageCb = null;
  #lastPageP = '';

  constructor() {
    this.enabled = motionEnabled() && 'IntersectionObserver' in window;
    if (!this.enabled) return;
    this.#lastY = window.scrollY;
    this.#observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        this.#items.forEach((item) => {
          if (item.element !== entry.target) return;
          item.near = entry.isIntersecting;
          if (!item.near) item.settle = true;
          item.targets.forEach((node) => node.classList.toggle('is-live', item.near));
        });
        this.#velItems.forEach((item) => {
          if (item.element === entry.target) item.near = entry.isIntersecting;
        });
      });
      this.#request();
    }, { rootMargin: '25% 0px' });
    window.addEventListener('scroll', this.#onScroll, { passive: true });
    window.addEventListener('resize', this.#request);
  }

  /* Aim `target` at the leaf element that actually moves so CSS custom
     properties (registered with inherits: false) never restyle a subtree. */
  track(element, { prop = '', progress = through, target = element, apply = null } = {}) {
    if (!this.enabled || !element) return;
    const targets = (Array.isArray(target) ? target : [target]).filter(Boolean);
    const item = { element, targets, prop, progress, apply, near: false, settle: false, value: null, text: '' };
    this.#items.push(item);
    this.#write(item, progress(element.getBoundingClientRect(), window.innerHeight));
    this.#observer.observe(element);
  }

  /* Delivers smoothed, clamped (-1..1) scroll velocity while `element` is near
     the viewport. Used for kinetic skew on the ticker. */
  trackVelocity(element, { prop = '--vel', target = element } = {}) {
    if (!this.enabled || !element) return;
    const targets = (Array.isArray(target) ? target : [target]).filter(Boolean);
    this.#velItems.push({ element, targets, prop, near: false, text: '' });
    this.#observer.observe(element);
  }

  onPageProgress(cb) {
    if (!this.enabled) return;
    this.#pageCb = cb;
    this.#request();
  }

  #onScroll = () => {
    const y = window.scrollY;
    const dy = y - this.#lastY;
    this.#lastY = y;
    this.#targetVel = clamp(dy / 48, -1, 1);
    this.#request();
  };

  #write(item, value) {
    item.value = value;
    const text = value.toFixed(3);
    if (text === item.text) return;
    item.text = text;
    if (item.prop) item.targets.forEach((node) => node.style.setProperty(item.prop, text));
    item.apply?.(value);
  }

  #request = () => {
    if (this.#frame) return;
    this.#frame = window.requestAnimationFrame(this.#tick);
  };

  #tick = (now) => {
    this.#frame = 0;
    const idle = now - this.#last > 200;
    const dt = idle ? 0.016 : Math.min(0.1, (now - this.#last) / 1000);
    this.#last = now;
    const height = window.innerHeight;

    /* Read phase: all geometry reads first. */
    const live = this.#items.filter((item) => item.near || item.settle);
    live.forEach((item) => { item.goal = item.progress(item.element.getBoundingClientRect(), height); });
    let pageP = null;
    if (this.#pageCb) {
      const max = Math.max(1, document.documentElement.scrollHeight - height);
      pageP = clamp01(window.scrollY / max);
    }

    /* Write phase: ease and apply only what changed. */
    const step = 1 - Math.exp(-dt * RATE);
    let moving = false;
    live.forEach((item) => {
      const gap = item.goal - item.value;
      if (item.settle || Math.abs(gap) < SETTLED) {
        item.settle = false;
        this.#write(item, item.goal);
      } else {
        this.#write(item, item.value + gap * step);
        moving = true;
      }
    });

    /* Eased velocity decays back to 0 when scrolling stops. */
    this.#velocity += (this.#targetVel - this.#velocity) * (1 - Math.exp(-dt * VEL_DECAY));
    this.#targetVel *= Math.exp(-dt * 18);
    if (Math.abs(this.#velocity) < 0.004 && Math.abs(this.#targetVel) < 0.004) {
      this.#velocity = 0;
      this.#targetVel = 0;
    } else {
      moving = true;
    }
    const vText = this.#velocity.toFixed(3);
    this.#velItems.forEach((item) => {
      if (!item.near && item.text === '0.000') return;
      const next = item.near ? vText : '0.000';
      if (next === item.text) return;
      item.text = next;
      item.targets.forEach((node) => node.style.setProperty(item.prop, next));
    });

    if (pageP !== null) {
      const pText = pageP.toFixed(4);
      if (pText !== this.#lastPageP) {
        this.#lastPageP = pText;
        this.#pageCb(pageP);
      }
    }

    if (moving) this.#request();
  };
}

export const stage = new Stage();

/* ------------------------------------------------- cinematic anchor scroll */

/* Smooth, deliberately paced programmatic scroll for anchor buttons and the
   story chapter rail so visitors enjoy the wall breach and section animations
   along the way instead of whipping past in 400ms. Cancels immediately on any
   manual wheel, touch or navigation key input. */
let glideFrame = 0;

export function cancelScroll() {
  if (!glideFrame) return;
  window.cancelAnimationFrame(glideFrame);
  glideFrame = 0;
}

const easeInOutQuart = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - ((-2 * t + 2) ** 4) / 2);

export function smoothScrollTo(targetY, { minMs = 1400, maxMs = 5200, msPerPx = 0.58 } = {}) {
  cancelScroll();
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const goal = Math.max(0, Math.min(maxScroll, targetY));
  if (!motionEnabled()) {
    window.scrollTo({ top: goal, behavior: 'auto' });
    return;
  }
  const start = window.scrollY;
  const delta = goal - start;
  const dist = Math.abs(delta);
  if (dist < 2) return;

  const duration = Math.max(minMs, Math.min(maxMs, 950 + dist * msPerPx));
  const t0 = performance.now();

  const stop = () => {
    cancelScroll();
    cleanup();
  };
  const onKey = (e) => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) stop();
  };
  const cleanup = () => {
    window.removeEventListener('wheel', stop);
    window.removeEventListener('touchstart', stop);
    window.removeEventListener('keydown', onKey);
  };
  window.addEventListener('wheel', stop, { passive: true });
  window.addEventListener('touchstart', stop, { passive: true });
  window.addEventListener('keydown', onKey);

  const step = (now) => {
    const t = Math.min(1, (now - t0) / duration);
    const y = start + delta * easeInOutQuart(t);
    window.scrollTo({ top: y, behavior: 'instant' });
    if (t < 1) {
      glideFrame = window.requestAnimationFrame(step);
    } else {
      glideFrame = 0;
      cleanup();
    }
  };
  glideFrame = window.requestAnimationFrame(step);
}

