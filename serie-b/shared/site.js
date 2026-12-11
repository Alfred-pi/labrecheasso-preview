/* Interactions communes aux trois propositions simplifiées de La Brèche.
   Léger, accessible, sans effets invasifs ni prise de contrôle du défilement. */

function initMenu() {
  const toggle = document.querySelector('[data-menu-toggle]');
  const menu = document.querySelector('[data-menu]');
  if (!toggle || !menu) return;

  const setOpen = (open) => {
    toggle.setAttribute('aria-expanded', String(open));
    menu.toggleAttribute('data-open', open);
    document.body.toggleAttribute('data-menu-open', open);
    const label = toggle.querySelector('[data-menu-label]');
    if (label) label.textContent = open ? 'Fermer' : 'Menu';
  };

  toggle.addEventListener('click', () => {
    setOpen(toggle.getAttribute('aria-expanded') !== 'true');
  });

  menu.addEventListener('click', (event) => {
    if (event.target.closest('a')) setOpen(false);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
      setOpen(false);
      toggle.focus();
    }
  });

  const mq = window.matchMedia('(min-width: 860px)');
  mq.addEventListener?.('change', (e) => {
    if (e.matches) setOpen(false);
  });
}

function initNewsFilter() {
  const groups = document.querySelectorAll('[data-news-root]');
  groups.forEach((root) => {
    const buttons = Array.from(root.querySelectorAll('[data-news-filter]'));
    const items = Array.from(root.querySelectorAll('[data-news-item]'));
    const status = root.querySelector('[data-news-status]');
    if (!buttons.length || !items.length) return;

    const applyFilter = (category) => {
      let visible = 0;
      items.forEach((item) => {
        const match = category === 'toutes' || item.dataset.category === category;
        item.hidden = !match;
        if (match) visible += 1;
      });
      buttons.forEach((btn) => {
        btn.setAttribute('aria-pressed', String(btn.dataset.newsFilter === category));
      });
      if (status) {
        status.textContent =
          visible <= 1 ? `${visible} nouvelle affichée.` : `${visible} nouvelles affichées.`;
      }
    };

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => applyFilter(btn.dataset.newsFilter));
    });
  });
}

function initAccordions() {
  document.querySelectorAll('[data-accordion]').forEach((root) => {
    const triggers = Array.from(root.querySelectorAll('[data-accordion-trigger]'));
    triggers.forEach((trigger) => {
      const panelId = trigger.getAttribute('aria-controls');
      const panel = panelId ? document.getElementById(panelId) : null;
      if (!panel) return;

      trigger.addEventListener('click', () => {
        const isOpen = trigger.getAttribute('aria-expanded') === 'true';
        const single = root.dataset.accordion === 'single';
        if (single && !isOpen) {
          triggers.forEach((other) => {
            if (other === trigger) return;
            other.setAttribute('aria-expanded', 'false');
            const otherPanel = document.getElementById(other.getAttribute('aria-controls') || '');
            if (otherPanel) otherPanel.setAttribute('data-open', 'false');
          });
        }
        trigger.setAttribute('aria-expanded', String(!isOpen));
        panel.setAttribute('data-open', String(!isOpen));
      });
    });
  });
}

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
      feedback.textContent = `Merci${first ? ` ${first}` : ''}. Sur le site en ligne, votre demande sera envoyée directement au comité. Sur cette maquette, aucune donnée n'est transmise.`;
      feedback.hidden = false;
      form.reset();
      feedback.focus?.();
    });
  });
}

function initCopy() {
  document.querySelectorAll('[data-copy]').forEach((button) => {
    const source = document.querySelector(button.dataset.copy);
    const status = document.querySelector(button.dataset.copyStatus || '');
    if (!source) return;

    button.addEventListener('click', async () => {
      const text = source.textContent.trim();
      let copied = false;
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch {
        copied = false;
      }
      if (status) {
        status.textContent = copied
          ? 'IBAN copié dans le presse-papiers.'
          : 'Copie automatique impossible : sélectionnez le numéro manuellement.';
      }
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

initMenu();
initNewsFilter();
initAccordions();
initDemoForms();
initCopy();
initGentleReveal();
