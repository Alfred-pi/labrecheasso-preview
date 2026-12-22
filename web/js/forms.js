// Forms of the preview: conditional fields, validation in plain French and an
// honest confirmation. Nothing is sent yet; the real delivery is a later step.

const MESSAGES = {
  valueMissing: "Ce champ est nécessaire pour que le comité puisse vous répondre.",
  typeMismatch: "Cette adresse e-mail semble incomplète (exemple : prenom@exemple.ch).",
};
const WISHES = ["membre", "news", "projet", "question"];

function valueOf(form, name) {
  const control = form.elements[name];
  if (!control) return "";
  if (control instanceof RadioNodeList) return control.value;
  return control.type === "checkbox" ? (control.checked ? "on" : "") : control.value;
}

/** Shows a field only when another control has a given value: data-show-if="name=value". */
function initConditions(form) {
  const blocks = [...form.querySelectorAll("[data-show-if]")];
  const update = () => blocks.forEach((block) => {
    const [name, value] = block.dataset.showIf.split("=");
    const show = valueOf(form, name) === value;
    block.hidden = !show;
    // A hidden field must neither block the form nor be submitted.
    block.querySelectorAll("input, select, textarea").forEach((input) => { input.disabled = !show; });
  });
  form.addEventListener("change", update);
  form.addEventListener("reset", () => setTimeout(update));
  update();
}

function validate(form, input) {
  const slot = form.querySelector(`[data-error-for="${input.name}"]`);
  const state = input.validity;
  const message = state.valueMissing ? MESSAGES.valueMissing
    : state.typeMismatch ? MESSAGES.typeMismatch : "";
  input.setAttribute("aria-invalid", String(Boolean(message)));
  if (slot) {
    slot.textContent = message;
    slot.hidden = !message;
  }
  return !message;
}

/** Arriving from a project or a News link: ?souhait=projet&projet=cine-cour */
function prefill(form) {
  const query = new URLSearchParams(location.search);
  const wish = query.get("souhait");
  if (form.elements.souhait && WISHES.includes(wish)) form.elements.souhait.value = wish;
  const project = query.get("projet");
  if (project && form.elements.message && /^[a-z0-9-]+$/.test(project)) {
    form.elements.message.value = `À propos du projet « ${project.replaceAll("-", " ")} » : `;
  }
}

function initForm(form) {
  const feedback = form.querySelector("[data-form-feedback]");
  const required = () => [...form.querySelectorAll("[required]:not(:disabled)")];

  initConditions(form);
  prefill(form);

  form.addEventListener("focusout", (event) => {
    if (event.target.required && event.target.value) validate(form, event.target);
  });
  form.addEventListener("input", (event) => {
    if (event.target.getAttribute("aria-invalid") === "true") validate(form, event.target);
    feedback.hidden = true;
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const invalid = required().filter((input) => !validate(form, input));
    if (invalid.length) {
      invalid[0].focus();
      return;
    }
    const first = form.elements.nom.value.trim().split(/\s+/)[0];
    const what = form.dataset.form === "adhesion" ? "votre demande d’adhésion" : "votre message";
    feedback.textContent = `Merci ${first}. Sur le site en ligne, ${what} partira directement au comité. Sur cette maquette, rien n’est envoyé.`;
    form.reset();
    feedback.hidden = false;
    feedback.focus();
  });
}

export function initForms(root) {
  root.querySelectorAll("form[data-form]").forEach(initForm);
}
