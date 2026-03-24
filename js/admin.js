const quotesTbody = document.getElementById("quotesTbody");
const emptyState = document.getElementById("emptyState");
const refreshBtn = document.getElementById("refreshBtn");
const logoutBtn = document.getElementById("logoutBtn");
const adminEmailLabel = document.getElementById("adminEmailLabel");

const emailDialog = document.getElementById("emailDialog");
const emailForm = document.getElementById("emailForm");
const cancelEmailBtn = document.getElementById("cancelEmailBtn");
const dialogTitle = document.getElementById("dialogTitle");
const dialogHint = document.getElementById("dialogHint");
const emailStatus = document.getElementById("emailStatus");

let selectedQuote = null;

function formatDate(dateText) {
  if (!dateText) return "-";
  const date = new Date(dateText);
  if (Number.isNaN(date.getTime())) return dateText;
  return new Intl.DateTimeFormat("es-ES", {
    dateStyle: "short",
    timeStyle: "short"
  }).format(date);
}

function sanitize(text) {
  return String(text || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function defaultTemplate(quote) {
  return `Hola {{name}},

Gracias por tu solicitud para ${quote.brand_model}.
Hemos recibido tus datos y estamos preparando opciones ajustadas a tu presupuesto (${quote.budget}) para destino ${quote.destination_country}.

Si quieres, te enviamos hoy mismo una primera selección.

Un saludo,
Nennu Cars`;
}

function renderQuotes(quotes) {
  if (!quotes.length) {
    quotesTbody.innerHTML = "";
    emptyState.hidden = false;
    return;
  }

  emptyState.hidden = true;
  quotesTbody.innerHTML = quotes.map((q) => `
    <tr>
      <td>${q.id}</td>
      <td>${sanitize(formatDate(q.created_at))}</td>
      <td>${sanitize(q.full_name)}</td>
      <td>${sanitize(q.email)}</td>
      <td>${sanitize(q.phone || "-")}</td>
      <td>${sanitize(q.destination_country)}</td>
      <td>${sanitize(q.brand_model)}</td>
      <td>${sanitize(q.budget)}</td>
      <td class="admin-cell-note">${sanitize(q.message || q.requirements || "-")}</td>
      <td>
        <button class="admin-btn js-email-btn" data-id="${q.id}">Enviar correo</button>
      </td>
    </tr>
  `).join("");

  const emailButtons = document.querySelectorAll(".js-email-btn");
  emailButtons.forEach((button) => {
    button.addEventListener("click", () => {
      const id = Number(button.getAttribute("data-id"));
      const quote = quotes.find((item) => item.id === id);
      if (!quote) return;

      selectedQuote = quote;
      emailStatus.hidden = true;
      emailStatus.textContent = "";
      dialogTitle.textContent = `Enviar correo a ${quote.full_name}`;
      dialogHint.textContent = `${quote.email} | ${quote.brand_model}`;
      emailForm.subject.value = `Tu solicitud para ${quote.brand_model}`;
      emailForm.body.value = defaultTemplate(quote);
      emailDialog.showModal();
    });
  });
}

async function loadAdmin() {
  const meResponse = await fetch("/api/admin/me");
  if (!meResponse.ok) {
    window.location.href = "/admin";
    return;
  }
  const meData = await meResponse.json();
  adminEmailLabel.textContent = `Sesión iniciada: ${meData.admin.email}`;
}

async function loadQuotes() {
  const response = await fetch("/api/admin/quotes");
  if (!response.ok) {
    if (response.status === 401) {
      window.location.href = "/admin";
      return;
    }
    throw new Error("No se pudieron cargar las solicitudes");
  }
  const data = await response.json();
  renderQuotes(data.data || []);
}

refreshBtn?.addEventListener("click", () => {
  loadQuotes().catch((error) => {
    alert(error.message);
  });
});

logoutBtn?.addEventListener("click", async () => {
  await fetch("/api/admin/logout", { method: "POST" });
  window.location.href = "/admin";
});

cancelEmailBtn?.addEventListener("click", () => {
  emailDialog.close();
});

emailForm?.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!selectedQuote) return;

  emailStatus.hidden = true;
  emailStatus.textContent = "";

  const payload = {
    subject: String(emailForm.subject.value || "").trim(),
    body: String(emailForm.body.value || "").trim()
  };

  try {
    const response = await fetch(`/api/admin/quotes/${selectedQuote.id}/send-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.error || "No se pudo enviar el correo");
    }

    emailStatus.textContent = "Correo enviado correctamente.";
    emailStatus.hidden = false;
    emailDialog.close();
  } catch (error) {
    emailStatus.textContent = error.message;
    emailStatus.hidden = false;
  }
});

Promise.all([loadAdmin(), loadQuotes()]).catch((error) => {
  alert(error.message);
});
