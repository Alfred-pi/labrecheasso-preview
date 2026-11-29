/* Entry point. The base behaviours (reveals, demo form, copy button) come
   first so the page works even if the wall fails to start. */

import { initLanding } from './landing.js';
import {
  initAnchorScroll, initContact, initCover, initGallery, initHeader, initJoin, initMagnetic,
  initMenu, initPageBar, initPictures, initTicker, initWords,
} from './sections.js';
import { initStory } from './story.js';

initLanding();
initMenu();
initAnchorScroll();
initHeader();
initPageBar(document.querySelector('[data-page-bar]'));
initCover(document.querySelector('#association'));
initWords(document.querySelector('[data-words]'));
initPictures();
initTicker();
initGallery(document.querySelector('[data-gallery]'));
initJoin(document.querySelector('#participer'));
initContact(document.querySelector('[data-contact]'));
initMagnetic();

initStory(document.querySelector('[data-story]')).catch((error) => {
  console.warn('[mur]', error);
  document.documentElement.classList.remove('wall');
});
