const rows = document.querySelector("#rows");
const message = document.querySelector("#status");
const form = document.querySelector("form");
const add = document.querySelector("#add");

function drawRow({title="", body=""} = {}) {
  const row = document.querySelector("template").content.firstElementChild.cloneNode(true);
  row.querySelector("input").value = title;
  row.querySelector("textarea").value = body;
  row.querySelector("button").onclick = () => {
    if (rows.children.length === 1) {
      message.textContent = "Gardez au moins une annonce.";
      return;
    }
    row.remove();
    message.textContent = "Annonce retirée. Enregistrez pour appliquer ce changement.";
  };
  return row;
}

function readRows() {
  return [...rows.children].map(row => ({
    title: row.querySelector("input").value.trim(),
    body: row.querySelector("textarea").value.trim()
  }));
}

form.oninput = event => {
  message.textContent = "Modifications en attente d’enregistrement.";
  event.target.setCustomValidity(event.target.value.trim() ? "" : "Écrivez quelques mots.");
};
form.onsubmit = event => {
  event.preventDefault();
  try {
    localStorage.setItem(key, JSON.stringify(readRows()));
    message.textContent = "Aperçu enregistré. Ouvrez une proposition pour le consulter.";
  } catch {
    message.textContent = "Stockage local indisponible. Vous pouvez télécharger les annonces.";
  }
};
add.onclick = () => {
  const row = drawRow();
  rows.prepend(row);
  row.querySelector("input").focus();
};
document.querySelector("#download").onclick = () => {
  if (!form.reportValidity()) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(readRows(), null, 2)], {type:"application/json"}));
  a.download = "news.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
fetch("../news.json").then(response => response.json()).then(examples => {
  rows.replaceChildren(...(loadDraft() || examples).map(drawRow));
  document.querySelector("#save").disabled = false;
  document.querySelector("#reset").onclick = () => {
    try {
      localStorage.removeItem(key);
      rows.replaceChildren(...examples.map(drawRow));
      message.textContent = "Les exemples sont rétablis.";
    } catch {
      message.textContent = "Votre navigateur bloque le stockage local.";
    }
  };
}).catch(() => {
  message.textContent = "Chargement des exemples impossible. Ouvrez le lien de prévisualisation en ligne.";
});
