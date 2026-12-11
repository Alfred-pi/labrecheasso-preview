// No network requests. News drafts are shared by the ten previews on this device.
const key = "labreche.ateliers.news.v1";
function loadDraft() {
  try {
    const items = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(items) && items.length && items.every(item =>
      typeof item?.title === "string" && typeof item.body === "string")) return items;
  } catch { /* The original announcements also work without storage. */ }
}
const items = document.querySelector("#items");
if (items) {
  const entries = loadDraft();
  if (entries) {
    items.replaceChildren(...entries.map(({title, body}) => {
      const row = document.createElement("details");
      const heading = document.createElement("summary");
      const description = document.createElement("p");
      heading.textContent = title;
      description.textContent = body;
      row.append(heading, description);
      return row;
    }));
    document.querySelector("#sample").textContent = "Aperçu local";
  }

  const form = document.querySelector("form");
  form.addEventListener("submit", event => {
    event.preventDefault();
    const fields = new FormData(form);
    form.querySelector("output").textContent =
      `Bonjour, je m’appelle ${fields.get("nom").trim()} et j’aimerais devenir membre de La Brèche. Vous pouvez me joindre à ${fields.get("email")}. (Exemple, aucun envoi.)`;
  });
  form.addEventListener("input", () => form.querySelector("output").textContent = "");
}
