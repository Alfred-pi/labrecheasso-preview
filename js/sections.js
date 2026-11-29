/* Behaviours of the sections that follow the wall. Each one is independent,
   opt-in through a data attribute, and leaves the page readable when it does
   not run. Everything tied to the scroll goes through the one loop of
   motion.js; this file only says which element drives which number. */

import { motionEnabled } from './landing.js';
import { arriving, rising, smoothScrollTo, stage, through } from './motion.js';

/* ----------------------------------------------------- global progress bar */

export function initPageBar(bar) {
  if (!bar || !stage.enabled) return;
  stage.onPageProgress((p) => {
    bar.style.transform = `scaleX(${p.toFixed(4)})`;
  });
}

/* ------------------------------------------------- statute: words ink in */

/* Wraps every word of the element in a span (keeping inline tags such as
   <em>), then raises and inks them in as the sentence travels up the screen. */
export function initWords(element) {
  if (!element || !motionEnabled()) return;
  const words = [];
  const wrap = (node) => {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const fragment = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { fragment.append(part); return; }
          const word = document.createElement('span');
          word.className = 'word';
          word.textContent = part;
          words.push(word);
          fragment.append(word);
        });
        child.replaceWith(fragment);
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        wrap(child);
      }
    });
  };
  wrap(element);

  if (!stage.enabled) {
    words.forEach((word) => word.classList.add('is-on'));
    return;
  }

  let shown = -1;
  stage.track(element, {
    progress: through,
    apply: (progress) => {
      const lit = Math.round(Math.min(1, Math.max(0, (progress - 0.1) / 0.42)) * words.length);
      if (lit === shown) return;
      shown = lit;
      words.forEach((word, index) => word.classList.toggle('is-on', index < lit));
    },
  });
}

/* --------------------------------------------- city behind & stage unfold */

/* While #association rises over the city, the city recedes and dims slightly
   while the section stage unfolds from 0.94 to full width. */
export function initCover(section) {
  if (!section) return;
  const canvas = document.querySelector('[data-wall]');
  if (canvas) stage.track(section, { prop: '--cover', target: canvas, progress: rising(1, 0) });
  const inner = section.querySelector('[data-unfold]');
  if (inner) stage.track(section, { prop: '--unfold', target: inner, progress: rising(1, 0.25) });
  const col = section.querySelector('[data-drift-col]');
  if (col) stage.track(col, { prop: '--col-drift', progress: through });
}

/* -------------------------------------------------------------- pictures */

/* Each picture opens from the center like a breach (--wipe splits two covers
   apart from a brick seam) while zooming into focus and drifting with scroll
   (--shift). Written directly onto the image/frame leaves. */
export function initPictures() {
  document.querySelectorAll('[data-picture]').forEach((element) => {
    const frame = element.classList.contains('breach-frame') ? element : element.querySelector('.breach-frame');
    const img = element.querySelector('img');
    const targets = [frame, img].filter(Boolean);
    if (frame) stage.track(element, { prop: '--wipe', target: targets, progress: rising(0.95, 0.44) });
    if (img) stage.track(element, { prop: '--shift', target: img, progress: through });
    const caption = element.querySelector('figcaption');
    if (caption) stage.track(element, { prop: '--wipe', target: caption, progress: rising(0.85, 0.45) });
  });
}

/* -------------------------------------------------------- double ticker */

export function initTicker() {
  const wrap = document.querySelector('[data-ticker-stage]');
  if (!wrap) return;
  const rows = Array.from(wrap.querySelectorAll('[data-ticker]'));
  rows.forEach((row) => {
    stage.track(wrap, { prop: '--slide', target: row, progress: through });
  });
  stage.trackVelocity(wrap, { prop: '--vel', target: rows });
  const rule = wrap.querySelector('[data-ticker-rule]');
  if (rule) stage.track(wrap, { prop: '--rule', target: rule, progress: rising(0.92, 0.35) });
}

/* ------------------------------------------------------ projects gallery */

const PINNED_QUERY = '(min-width: 900px) and (min-height: 560px)';

export function initGallery(section) {
  if (!section) return;
  const track = section.querySelector('[data-gallery-track]');
  const count = section.querySelector('[data-gallery-count]');
  const watermark = section.querySelector('[data-gallery-watermark]');
  const bar = section.querySelector('[data-gallery-bar]');
  const works = Array.from(section.querySelectorAll('.work'));
  const media = window.matchMedia(PINNED_QUERY);
  let pinned = false;
  let overflow = 0;
  let current = 0;
  let target = 0;
  let vel = 0;
  let frame = 0;
  let last = 0;
  let shown = -1;
  let near = true;
  let boxes = [];

  /* Mobile sticky deck: when a card approaches the top, the card directly
     behind it scales down and dims (--deck) for a physical stacked-deck feel. */
  if (stage.enabled) {
    works.forEach((work, index) => {
      const next = works[index + 1];
      if (!next) return;
      stage.track(next, { prop: '--deck', target: work, progress: rising(0.9, 0.16) });
    });
  }

  const setProp = (box, node, name, value) => {
    const text = value.toFixed(3);
    if (box[name] === text) return;
    box[name] = text;
    node.style.setProperty(name, text);
  };

  /* shift: how far the row has moved to the left, in pixels.
     tilt: velocity-driven banking angle (-1..1). */
  const paint = (progress, shift, tilt) => {
    if (bar) bar.style.transform = `scaleX(${progress.toFixed(4)})`;
    if (watermark) watermark.style.transform = `translate3d(${(-progress * 18).toFixed(2)}vw, 0, 0)`;
    const width = window.innerWidth;
    const centre = width / 2;
    let active = 0;
    boxes.forEach((box, index) => {
      const left = box.left - shift;
      const drift = Math.max(-1.2, Math.min(1.2, (left + box.width / 2 - centre) / width));
      const open = Math.max(0, Math.min(1, (width * 0.98 - left) / (width * 0.46)));
      setProp(box, box.media, '--open', open);
      setProp(box, box.img, '--open', open);
      setProp(box, box.img, '--drift', drift);
      setProp(box, box.work, '--tilt', tilt);
      if (left < centre) active = index;
    });
    if (active !== shown) {
      shown = active;
      const label = String(active + 1).padStart(2, '0');
      if (count) count.textContent = label;
      if (watermark) watermark.textContent = label;
    }
  };

  const step = (now) => {
    frame = 0;
    const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
    last = now;
    const prev = current;
    const gap = target - current;
    current = Math.abs(gap) < 0.0003 ? target : current + gap * (1 - Math.exp(-dt * 7.5));
    const instVel = Math.max(-1, Math.min(1, ((current - prev) * overflow) / (dt * 2400)));
    vel += (instVel - vel) * (1 - Math.exp(-dt * 12));
    if (Math.abs(vel) < 0.003 && current === target) vel = 0;
    const shift = current * overflow;
    track.style.transform = `translate3d(${(-shift).toFixed(1)}px, 0, 0)`;
    paint(current, shift, vel);
    if (current !== target || vel !== 0) frame = requestAnimationFrame(step);
  };

  const onScroll = () => {
    if (!pinned || !near) return;
    const rect = section.getBoundingClientRect();
    const distance = section.offsetHeight - window.innerHeight;
    target = distance > 0 ? Math.min(1, Math.max(0, -rect.top / distance)) : 0;
    if (target === current && vel === 0) return;
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(step);
  };

  const layout = () => {
    const shouldPin = motionEnabled() && media.matches;
    if (shouldPin !== pinned) {
      pinned = shouldPin;
      section.classList.toggle('is-pinned', pinned);
      track.style.removeProperty('transform');
      works.forEach((w) => w.style.removeProperty('--tilt'));
      if (!pinned) section.style.removeProperty('height');
    }
    boxes = works.map((work) => ({
      work,
      media: work.querySelector('.work__media'),
      img: work.querySelector('.work__media img'),
      left: work.offsetLeft,
      width: work.offsetWidth,
    }));
    if (pinned) {
      overflow = Math.max(0, track.scrollWidth - window.innerWidth);
      section.style.height = `${window.innerHeight + overflow}px`;
      track.style.transform = `translate3d(${(-current * overflow).toFixed(1)}px, 0, 0)`;
      paint(current, current * overflow, 0);
      onScroll();
    } else {
      const room = track.scrollWidth - track.clientWidth;
      paint(room > 0 ? track.scrollLeft / room : 0, track.scrollLeft, 0);
    }
  };

  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => {
      near = entries[0].isIntersecting;
      if (near) onScroll();
    }, { rootMargin: '20% 0px' }).observe(section);
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', layout);
  media.addEventListener?.('change', layout);
  window.addEventListener('load', layout);
  document.fonts?.ready.then(layout);
  layout();
}

/* ------------------------------------------------------ sheet on the wall */

/* The join title shears together from opposite sides (--split), the wall
   drifts in parallax (--depth), the form drops in 3D perspective onto the
   wall (--post), and the support block counters from the other side (--rise). */
export function initJoin(section) {
  if (!section) return;
  const wall = section.querySelector('.join__wall');
  if (wall) stage.track(section, { prop: '--depth', target: wall, progress: through });
  const split = section.querySelector('[data-split]');
  if (split) {
    const a = split.querySelector('[data-split-a]');
    const b = split.querySelector('[data-split-b]');
    stage.track(split, { prop: '--split', target: [a, b], progress: rising(0.95, 0.36) });
  }
  const sheet = section.querySelector('[data-sheet]');
  if (sheet) stage.track(sheet, { prop: '--post', progress: rising(1, 0.44) });
  const support = section.querySelector('[data-support]');
  if (support) stage.track(support, { prop: '--rise', progress: rising(1, 0.46) });
}

/* ---------------------------------------------------------------- footer */

/* The page lifts off the footer like a stage curtain: content holds back
   while the cast shadow fades and the monumental logo unfolds in 3D. */
export function initContact(footer) {
  if (!footer) return;
  stage.track(footer, {
    prop: '--lift',
    target: Array.from(footer.querySelectorAll('[data-lift]')),
    progress: arriving,
  });
}

/* ---------------------------------------------------- cinematic anchor nav */

/* Intercepts in-page #anchor links (navbar, hero CTAs, brand logo, skip link)
   so clicking a button glides slowly enough to enjoy the opening breach and
   section choreographies instead of jumping instantaneously. */
export function initAnchorScroll() {
  if (!motionEnabled()) return;
  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link) return;
    const hash = link.getAttribute('href');
    if (!hash || hash.length < 2) return;
    const target = document.querySelector(hash);
    if (!target) return;
    event.preventDefault();
    const header = document.querySelector('.site-header');
    const pad = hash === '#top' ? 0 : (header ? Math.min(header.offsetHeight, 76) : 0);
    const y = hash === '#top' ? 0 : target.getBoundingClientRect().top + window.scrollY - pad;
    smoothScrollTo(y);
    if (history.replaceState) history.replaceState(null, '', hash);
  });
}

/* ------------------------------------------------------- magnetic buttons */

/* Subtle pointer pull on desktop fine pointers only (pure transform, zero
   layout read during idle). */
export function initMagnetic() {
  if (!motionEnabled() || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  document.querySelectorAll('[data-magnetic]').forEach((btn) => {
    let rect = null;
    btn.addEventListener('pointerenter', () => { rect = btn.getBoundingClientRect(); });
    btn.addEventListener('pointermove', (e) => {
      if (!rect) rect = btn.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width - 0.5) * 10;
      const y = ((e.clientY - rect.top) / rect.height - 0.5) * 8;
      btn.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }, { passive: true });
    btn.addEventListener('pointerleave', () => {
      rect = null;
      btn.style.removeProperty('transform');
    });
  });
}

/* ---------------------------------------------------------------- header */

export function initHeader() {
  /* Active section spy via IntersectionObserver (zero scroll listener cost) */
  const links = Array.from(document.querySelectorAll('[data-nav-link]'));
  if (links.length && 'IntersectionObserver' in window) {
    const map = new Map(links.map((a) => [a.dataset.navLink, a]));
    let active = '';
    const setActive = (id) => {
      if (id === active) return;
      active = id;
      links.forEach((a) => {
        if (a.dataset.navLink === id) a.setAttribute('aria-current', 'location');
        else a.removeAttribute('aria-current');
      });
    };
    const spy = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const id = entry.target.id;
        setActive(map.has(id) ? id : '');
      });
    }, { rootMargin: '-38% 0px -48% 0px' });
    ['top', 'association', 'projets', 'participer', 'contact'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) spy.observe(el);
    });
  }

  if (!motionEnabled()) return;
  const html = document.documentElement;
  let last = window.scrollY;
  let ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY;
    const delta = y - last;
    if (Math.abs(delta) < 6) return;
    last = y;
    const reading = html.dataset.scene === 'page' || !html.classList.contains('wall');
    const menuOpen = document.body.hasAttribute('data-menu-open');
    const next = reading && !menuOpen && delta > 0 && y > 240 ? 'away' : 'here';
    if (html.dataset.header !== next) html.dataset.header = next;
  };
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(update);
  }, { passive: true });
}

/* ---------------------------------------------------------- mobile menu */

export function initMenu() {
  const toggle = document.querySelector('[data-menu-toggle]');
  const label = document.querySelector('[data-menu-label]');
  const menu = document.querySelector('[data-menu]');
  if (!toggle || !menu) return;
  const set = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    if (label) label.textContent = open ? 'Fermer' : 'Menu';
    menu.toggleAttribute('data-open', open);
    document.body.toggleAttribute('data-menu-open', open);
  };
  toggle.addEventListener('click', () => set(toggle.getAttribute('aria-expanded') !== 'true'));
  menu.addEventListener('click', (event) => { if (event.target.closest('a')) set(false); });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      set(false);
      toggle.focus();
    }
  });
  window.matchMedia('(min-width: 821px)').addEventListener?.('change', () => set(false));
}
