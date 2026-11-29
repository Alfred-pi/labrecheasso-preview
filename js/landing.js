/* Base behaviours of the page: reveals on entry, the demonstration form, the
   copy button.
   Everything is opt-in through data attributes; a page without JS stays fully
   readable because reveals only hide content under html.motion. */

const REVEAL_SELECTOR = '[data-reveal]';

function initReveal() {
  const targets = document.querySelectorAll(REVEAL_SELECTOR);
  if (!targets.length) return;
  if (!('IntersectionObserver' in window) || !document.documentElement.classList.contains('motion')) {
    targets.forEach((el) => el.classList.add('is-in'));
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      observer.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });
  targets.forEach((el) => observer.observe(el));
}

/* ---------------------------------------------------------------- form demo */

const MESSAGES = {
  valueMissing: 'Ce champ est nécessaire pour vous recontacter.',
  typeMismatch: 'Cette adresse e-mail semble incomplète (exemple : prenom@exemple.ch).',
};

function fieldMessage(input) {
  if (input.validity.valueMissing) return MESSAGES.valueMissing;
  if (input.validity.typeMismatch) return MESSAGES.typeMismatch;
  return '';
}

function showFieldError(form, input) {
  const slot = form.querySelector(`[data-error-for="${input.name}"]`);
  const message = fieldMessage(input);
  input.setAttribute('aria-invalid', message ? 'true' : 'false');
  if (!slot) return !message;
  slot.textContent = message;
  slot.hidden = !message;
  return !message;
}

function initDemoForms() {
  document.querySelectorAll('form[data-demo-form]').forEach((form) => {
    const feedback = form.querySelector('[data-form-feedback]');
    const inputs = Array.from(form.querySelectorAll('input[required], textarea[required]'));

    inputs.forEach((input) => {
      input.addEventListener('blur', () => { if (input.value) showFieldError(form, input); });
      input.addEventListener('input', () => {
        if (input.getAttribute('aria-invalid') === 'true') showFieldError(form, input);
      });
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const invalid = inputs.filter((input) => !showFieldError(form, input));
      if (invalid.length) {
        invalid[0].focus();
        return;
      }
      if (!feedback) return;
      const firstName = (form.elements.name?.value || '').trim().split(/\s+/)[0];
      feedback.textContent = `Merci${firstName ? ` ${firstName}` : ''}. Sur le site en ligne, votre demande partirait au comité. Ici, maquette : rien n'est envoyé.`;
      feedback.hidden = false;
      form.reset();
      feedback.focus?.();
    });
  });
}

/* --------------------------------------------------------------- copy text */

function initCopy() {
  document.querySelectorAll('[data-copy]').forEach((button) => {
    const source = document.querySelector(button.dataset.copy);
    const status = document.querySelector(button.dataset.copyStatus || '');
    if (!source) return;
    button.addEventListener('click', async () => {
      const text = source.textContent.trim();
      let ok = false;
      try {
        await navigator.clipboard.writeText(text);
        ok = true;
      } catch (error) {
        ok = false;
      }
      if (status) status.textContent = ok ? 'Copié.' : 'Copie impossible : sélectionnez le texte à la main.';
    });
  });
}

export function motionEnabled() {
  return document.documentElement.classList.contains('motion');
}

export function initLanding() {
  initReveal();
  initDemoForms();
  initCopy();
}
