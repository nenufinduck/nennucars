const form = document.getElementById("adminLoginForm");
const loginError = document.getElementById("loginError");

form?.addEventListener("submit", async (event) => {
  event.preventDefault();
  loginError.hidden = true;
  loginError.textContent = "";

  const formData = new FormData(form);
  const payload = {
    email: String(formData.get("email") || "").trim(),
    password: String(formData.get("password") || "")
  };

  try {
    const response = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await response.json();

    if (!response.ok || !data.ok) {
      throw new Error(data.error || "No se pudo iniciar sesión");
    }

    window.location.href = "/admin";
  } catch (error) {
    loginError.textContent = error.message;
    loginError.hidden = false;
  }
});
