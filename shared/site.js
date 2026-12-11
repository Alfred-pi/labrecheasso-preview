/* Interactions communes aux trois pistes de La Brèche.
   Volontairement minces : validation du formulaire de démonstration et
   apparition douce des blocs. Aucune prise de contrôle du défilement. */

function initDemoForms() {
  const messages = {
    valueMissing: 'Ce champ est nécessaire pour que le comité puisse vous répondre.',
    typeMismatch: 'Cette adresse e-mail semble incomplète (exemple : prenom@exemple.ch).',
  };

  const getMessage = (input) => {
    if (input.validity.valueMissing) return messages.valueMissing;
    if (input.validity.typeMismatch) return messages.typeMismatch;
    return '';
  };

  const validateField = (form, input) => {
    const slot = form.querySelector(`[data-error-for="${input.name}"]`);
    const msg = getMessage(input);
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (slot) {
      slot.textContent = msg;
      slot.hidden = !msg;
    }
    return !msg;
  };

  document.querySelectorAll('form[data-demo-form]').forEach((form) => {
    const feedback = form.querySelector('[data-form-feedback]');
    const required = Array.from(form.querySelectorAll('input[required], textarea[required]'));

    required.forEach((input) => {
      input.addEventListener('blur', () => {
        if (input.value) validateField(form, input);
      });
      input.addEventListener('input', () => {
        if (input.getAttribute('aria-invalid') === 'true') validateField(form, input);
      });
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const invalid = required.filter((input) => !validateField(form, input));
      if (invalid.length) {
        invalid[0].focus();
        return;
      }
      if (!feedback) return;
      const first = (form.elements.name?.value || '').trim().split(/\s+/)[0];
      feedback.textContent = `Merci${first ? ` ${first}` : ''}. Sur le site en ligne, votre demande partira directement au comité. Sur cette maquette, rien n'est envoyé.`;
      feedback.hidden = false;
      form.reset();
      feedback.focus?.();
    });
  });
}

function initGentleReveal() {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const targets = document.querySelectorAll('[data-fade]');
  if (!targets.length || reduced || !('IntersectionObserver' in window)) {
    targets.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      });
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.06 }
  );

  targets.forEach((el) => observer.observe(el));
}

initDemoForms();
initGentleReveal();
