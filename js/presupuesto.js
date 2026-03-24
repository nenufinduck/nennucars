const quoteForm = document.getElementById("quoteForm");

quoteForm?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const submitBtn = quoteForm.querySelector('button[type="submit"]');
  const originalText = submitBtn ? submitBtn.textContent : "";
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = "ENVIANDO...";
  }

  try {
    const formData = new FormData(quoteForm);
    const payload = Object.fromEntries(formData.entries());

    const response = await fetch("/api/quotes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });

    const data = await response.json();
    if (!response.ok || !data.ok) {
      throw new Error(data.error || "No se pudo enviar la solicitud");
    }

    window.location.href = "/html/thank-you.html";
  } catch (error) {
    alert(error.message);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = originalText;
    }
  }
});
