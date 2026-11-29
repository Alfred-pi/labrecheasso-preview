/* The opening story: binds the scroll to the wall.

   - reads how far the pinned section has been scrolled (0..1), eases it,
   - asks scene.js for the matching wall state and hands it to the renderer,
   - fades the text beats in and out and keeps the chapter rail in sync,
   - drops debris when a chapter breaks more of the wall.

   If WebGL fails at any point the "wall" class is removed from <html> and the
   section falls back to its plain layout (still image + text column). */

import { WallRenderer } from './wall/renderer.js';
import { Debris } from './wall/debris.js';
import { smoothScrollTo } from './motion.js';
import { BEATS, CHAPTERS, TAN, clamp01, span, sceneState } from './wall/scene.js';

const INTRO_MS = 3000;
const EASE_RATE = 6.5;           // how quickly the eased progress catches up, 1/s
const SLOW_FRAME_MS = 34;

/* Progress values at which a piece of the wall comes off (scrolling forward). */
const BREAKS = [
  { at: 0.3, kind: 'plaster', count: 16, radius: 0.34 },
  { at: 0.38, kind: 'plaster', count: 12, radius: 0.5 },
  { at: 0.5, kind: 'brick', count: 12, radius: 0.22 },
  { at: 0.68, kind: 'brick', count: 14, radius: 0.36 },
];

export async function initStory(root) {
  const html = document.documentElement;
  if (!root || !html.classList.contains('wall')) return;

  const fallBack = () => {
    html.classList.remove('wall');
    html.removeAttribute('data-scene');
  };

  const pin = root.querySelector('.story__pin');
  const wall = root.querySelector('.story__wall');
  const canvas = root.querySelector('[data-wall]');
  const beats = Array.from(root.querySelectorAll('[data-beat]'));
  const railButtons = Array.from(root.querySelectorAll('[data-chapter]'));

  let renderer;
  try {
    if (!WallRenderer.supported()) throw new Error('WebGL2 indisponible');
    renderer = new WallRenderer(canvas, { textureBase: 'textures/', photoUrl: 'media/plaine-de-plainpalais.webp' });
    await renderer.load();
  } catch (error) {
    console.warn('[mur] rendu désactivé :', error.message);
    fallBack();
    return;
  }

  /* a lost context cannot be drawn to: return to the plain layout */
  canvas.addEventListener('webglcontextlost', fallBack);

  const debris = new Debris(root.querySelector('[data-debris]'));
  debris.resize();

  /* ?scene=0.62 opens the page at that point of the story (review aid). */
  const requested = /[?&]scene=([\d.]+)/.exec(window.location.search);

  const state = {
    target: 0,
    progress: 0,
    intro: requested ? 1 : 0,
    introStart: 0,
    pointer: { x: 0, y: 0, tx: 0, ty: 0, active: false },
    visible: true,
    frame: 0,
    last: 0,
    slow: 0,
    broken: new Set(),
  };

  const travel = () => Math.max(1, root.offsetHeight - pin.offsetHeight);

  function measure() {
    const rect = root.getBoundingClientRect();
    state.target = clamp01(-rect.top / travel());
    /* wall: the header floats; city: it steps aside for the crossing;
       page: the next section has arrived and the header is solid */
    const nextNearTop = rect.bottom <= pin.offsetHeight * 0.45;
    const scene = nextNearTop ? 'page' : (state.target >= 0.8 ? 'city' : 'wall');
    const hidden = rect.bottom <= -4 ? '1' : '0';
    /* written only on change: this runs on every scroll event of the page */
    if (html.dataset.scene !== scene) html.dataset.scene = scene;
    if (html.dataset.wallHidden !== hidden) html.dataset.wallHidden = hidden;
  }

  function applyBeats(p) {
    beats.forEach((beat) => {
      const timing = BEATS[beat.dataset.beat];
      if (!timing) return;
      const fadeIn = timing.in[0] < 0 ? 1 : span(p, timing.in[0], timing.in[1]);
      const fadeOut = span(p, timing.out[0], timing.out[1]);
      beat.style.setProperty('--in', fadeIn.toFixed(3));
      beat.style.setProperty('--out', fadeOut.toFixed(3));
      beat.toggleAttribute('data-off', fadeIn <= 0 || fadeOut >= 1);
    });
    pin.style.setProperty('--progress', p.toFixed(4));
    const arrive = span(p, BEATS.arrive.in[0], BEATS.arrive.in[1]).toFixed(3);
    pin.style.setProperty('--arrive', arrive);
    wall.style.setProperty('--arrive', arrive);
    pin.style.setProperty('--hint', (1 - span(p, 0.01, 0.05)).toFixed(3));
    /* the veil that calms the wall under the copy lifts before the crossing */
    wall.style.setProperty('--veil-strength', (1 - span(p, 0.77, 0.85)).toFixed(3));

    let active = CHAPTERS[0].id;
    CHAPTERS.forEach((chapter) => { if (p >= chapter.at - 0.085) active = chapter.id; });
    railButtons.forEach((button) => {
      button.setAttribute('aria-current', button.dataset.chapter === active ? 'true' : 'false');
    });
  }

  /* Where the breach sits on screen, in CSS pixels, for the debris. */
  function breachOnScreen(scene) {
    const width = wall.clientWidth || pin.clientWidth;
    const height = wall.clientHeight || pin.clientHeight;
    const reach = TAN * Math.max(scene.cam[2], 0.2);
    const metre = height / (2 * reach);
    return {
      x: width / 2 + (scene.breach[0] - scene.cam[0]) * metre,
      y: height / 2 - (scene.breach[1] - scene.cam[1]) * metre,
      metre,
    };
  }

  function dropDebris(scene, previous, current) {
    if (current <= previous) {
      BREAKS.forEach((step) => { if (current < step.at - 0.04) state.broken.delete(step.at); });
      return;
    }
    BREAKS.forEach((step) => {
      if (previous < step.at && current >= step.at && !state.broken.has(step.at)) {
        state.broken.add(step.at);
        const { x, y, metre } = breachOnScreen(scene);
        debris.burst({ x, y, radius: step.radius * metre, count: step.count, kind: step.kind });
      }
    });
  }

  function frame(now) {
    state.frame = 0;
    const dt = Math.min(0.1, (now - state.last) / 1000 || 0.016);
    state.last = now;

    let moving = false;

    if (state.intro < 1) {
      const before = state.intro;
      state.intro = clamp01((now - state.introStart) / INTRO_MS);
      moving = true;
      /* the first chip of plaster falls during the intro */
      if (before < 0.5 && state.intro >= 0.5) {
        const scene = sceneState({ progress: 0, intro: 1, aspect: renderer.aspect, pointer: state.pointer });
        const { x, y, metre } = breachOnScreen(scene);
        debris.burst({ x, y, radius: 0.12 * metre, count: 10, kind: 'plaster' });
      }
    }

    const previous = state.progress;
    const gap = state.target - state.progress;
    if (Math.abs(gap) > 0.0002) {
      state.progress += gap * (1 - Math.exp(-dt * EASE_RATE));
      moving = true;
    } else {
      state.progress = state.target;
    }

    const pointer = state.pointer;
    const dx = pointer.tx - pointer.x;
    const dy = pointer.ty - pointer.y;
    if (Math.abs(dx) + Math.abs(dy) > 0.001) {
      pointer.x += dx * (1 - Math.exp(-dt * 5));
      pointer.y += dy * (1 - Math.exp(-dt * 5));
      moving = true;
    }

    const scene = sceneState({
      progress: state.progress,
      intro: state.intro,
      aspect: renderer.aspect,
      pointer,
    });
    renderer.render(scene);
    applyBeats(state.progress);
    dropDebris(scene, previous, state.progress);

    /* drop the internal resolution if the device cannot keep up */
    if (moving && dt * 1000 > SLOW_FRAME_MS) {
      state.slow += 1;
      if (state.slow > 14) { state.slow = 0; renderer.degrade(); }
    } else if (state.slow > 0) {
      state.slow -= 1;
    }

    if (moving && state.visible) wake();
  }

  function wake() {
    if (state.frame || !state.visible) return;
    state.frame = requestAnimationFrame(frame);
  }

  const onResize = () => {
    renderer.resize();
    debris.resize();
    measure();
    wake();
  };
  window.addEventListener('scroll', () => { measure(); wake(); }, { passive: true });
  window.addEventListener('resize', onResize);
  window.visualViewport?.addEventListener('resize', onResize);
  if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(wall);
  window.addEventListener('pointermove', (event) => {
    if (event.pointerType !== 'mouse') return;
    state.pointer.active = true;
    state.pointer.tx = (event.clientX / window.innerWidth) * 2 - 1;
    state.pointer.ty = -((event.clientY / window.innerHeight) * 2 - 1);
    wake();
  }, { passive: true });

  new IntersectionObserver((entries) => {
    state.visible = entries[0].isIntersecting;
    if (state.visible) { state.last = performance.now(); wake(); }
  }).observe(root);

  railButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const chapter = CHAPTERS.find((item) => item.id === button.dataset.chapter);
      if (!chapter) return;
      const top = root.getBoundingClientRect().top + window.scrollY + chapter.at * travel();
      smoothScrollTo(top, { minMs: 1300, maxMs: 4200, msPerPx: 0.65 });
    });
  });

  if (requested) {
    const top = root.getBoundingClientRect().top + window.scrollY + clamp01(parseFloat(requested[1])) * travel();
    window.scrollTo({ top, behavior: 'instant' });
    measure();
    state.progress = state.target;
  } else {
    measure();
    state.progress = state.target;
    /* a visitor who reloads in the middle of the page skips the intro */
    if (state.target > 0.02) state.intro = 1;
  }

  state.introStart = performance.now() + 250;
  state.last = performance.now();
  applyBeats(state.progress);
  renderer.render(sceneState({
    progress: state.progress, intro: state.intro, aspect: renderer.aspect, pointer: state.pointer,
  }));
  canvas.classList.add('is-ready');
  wake();
}
