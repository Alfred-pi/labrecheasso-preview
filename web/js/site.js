// Entry point: each behaviour lives in its own module and only touches its own markup.
import { initNavigation } from "./nav.js";
import { initForms } from "./forms.js";

initNavigation(document.querySelector(".head"));
initForms(document);
