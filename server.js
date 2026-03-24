const path = require("path");
const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const nodemailer = require("nodemailer");
const { Pool } = require("pg");
require("dotenv").config();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;

if (!process.env.DATABASE_URL) {
  throw new Error("Falta DATABASE_URL. Configura tu conexion de Neon en .env");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function initDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id BIGSERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS quote_requests (
      id BIGSERIAL PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      destination_country TEXT NOT NULL,
      brand_model TEXT NOT NULL,
      year_range TEXT,
      budget TEXT NOT NULL,
      timeline TEXT,
      origin_market TEXT,
      requirements TEXT,
      delivery_city TEXT,
      transport_type TEXT,
      message TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS sent_emails (
      id BIGSERIAL PRIMARY KEY,
      quote_id BIGINT NOT NULL REFERENCES quote_requests(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      body TEXT NOT NULL,
      sent_to TEXT NOT NULL,
      sent_by_admin TEXT NOT NULL,
      sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function seedAdmin() {
  const adminEmail = process.env.ADMIN_EMAIL || "admin@nennu.local";
  const adminPassword = process.env.ADMIN_PASSWORD || "admin12345";

  const existing = await pool.query("SELECT id FROM admin_users WHERE email = $1", [adminEmail]);
  if (existing.rowCount > 0) return;

  const passwordHash = bcrypt.hashSync(adminPassword, 10);
  await pool.query(
    "INSERT INTO admin_users (email, password_hash) VALUES ($1, $2)",
    [adminEmail, passwordHash]
  );
  console.log(`[INIT] Admin creado: ${adminEmail}`);
  if (!process.env.ADMIN_PASSWORD) {
    console.log("[INIT] Cambia ADMIN_PASSWORD en .env para mayor seguridad.");
  }
}

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(
  session({
    secret: process.env.SESSION_SECRET || "dev-secret-cambiar-en-produccion",
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 1000 * 60 * 60 * 8
    }
  })
);

app.use(express.static(ROOT_DIR));

function isAuthenticated(req, res, next) {
  if (req.session && req.session.admin) return next();
  return res.status(401).json({ ok: false, error: "No autenticado" });
}

function smtpConfigured() {
  return Boolean(
    process.env.SMTP_HOST &&
      process.env.SMTP_PORT &&
      process.env.SMTP_USER &&
      process.env.SMTP_PASS
  );
}

function buildTransporter() {
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT),
    secure: String(process.env.SMTP_SECURE || "false").toLowerCase() === "true",
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    }
  });
}

app.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true });
  } catch {
    res.status(500).json({ ok: false });
  }
});

app.get("/admin", (req, res) => {
  const target = req.session && req.session.admin
    ? path.join(ROOT_DIR, "html", "admin.html")
    : path.join(ROOT_DIR, "html", "admin-login.html");
  res.sendFile(target);
});

app.get("/api/admin/me", (req, res) => {
  if (!req.session || !req.session.admin) {
    return res.status(401).json({ ok: false });
  }
  return res.json({ ok: true, admin: { email: req.session.admin.email } });
});

app.post("/api/admin/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ ok: false, error: "Email y password requeridos" });
    }

    const result = await pool.query("SELECT * FROM admin_users WHERE email = $1", [email]);
    if (result.rowCount === 0) {
      return res.status(401).json({ ok: false, error: "Credenciales invalidas" });
    }

    const admin = result.rows[0];
    const isMatch = bcrypt.compareSync(password, admin.password_hash);
    if (!isMatch) {
      return res.status(401).json({ ok: false, error: "Credenciales invalidas" });
    }

    req.session.admin = { id: admin.id, email: admin.email };
    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.post("/api/admin/logout", (req, res) => {
  if (!req.session) return res.json({ ok: true });
  req.session.destroy(() => res.json({ ok: true }));
});

app.post("/api/quotes", async (req, res) => {
  try {
    const payload = req.body || {};
    const requiredFields = ["fullName", "email", "destinationCountry", "brandModel", "budget"];
    const missing = requiredFields.find((field) => !String(payload[field] || "").trim());
    if (missing) {
      return res.status(400).json({ ok: false, error: `Falta el campo obligatorio: ${missing}` });
    }

    const result = await pool.query(
      `INSERT INTO quote_requests (
        full_name, email, phone, destination_country, brand_model, year_range, budget,
        timeline, origin_market, requirements, delivery_city, transport_type, message
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13
      ) RETURNING id`,
      [
        String(payload.fullName || "").trim(),
        String(payload.email || "").trim(),
        String(payload.phone || "").trim(),
        String(payload.destinationCountry || "").trim(),
        String(payload.brandModel || "").trim(),
        String(payload.yearRange || "").trim(),
        String(payload.budget || "").trim(),
        String(payload.timeline || "").trim(),
        String(payload.originMarket || "").trim(),
        String(payload.requirements || "").trim(),
        String(payload.deliveryCity || "").trim(),
        String(payload.transportType || "").trim(),
        String(payload.message || "").trim()
      ]
    );

    return res.status(201).json({ ok: true, id: result.rows[0].id });
  } catch (error) {
    return res.status(500).json({ ok: false, error: error.message });
  }
});

app.get("/api/admin/quotes", isAuthenticated, async (_req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM quote_requests ORDER BY created_at DESC, id DESC"
    );
    res.json({ ok: true, data: result.rows });
  } catch (error) {
    res.status(500).json({ ok: false, error: error.message });
  }
});

app.post("/api/admin/quotes/:id/send-email", isAuthenticated, async (req, res) => {
  try {
    if (!smtpConfigured()) {
      return res.status(400).json({
        ok: false,
        error: "SMTP no configurado. Completa las variables SMTP en .env"
      });
    }

    const quoteId = Number(req.params.id);
    if (!Number.isInteger(quoteId) || quoteId <= 0) {
      return res.status(400).json({ ok: false, error: "ID invalido" });
    }

    const quoteResult = await pool.query("SELECT * FROM quote_requests WHERE id = $1", [quoteId]);
    if (quoteResult.rowCount === 0) {
      return res.status(404).json({ ok: false, error: "Solicitud no encontrada" });
    }
    const quote = quoteResult.rows[0];

    const subject = String(req.body?.subject || "").trim();
    const body = String(req.body?.body || "").trim();
    if (!subject || !body) {
      return res.status(400).json({ ok: false, error: "Subject y body son obligatorios" });
    }

    const personalizedBody = body
      .replaceAll("{{name}}", quote.full_name)
      .replaceAll("{{email}}", quote.email)
      .replaceAll("{{brandModel}}", quote.brand_model)
      .replaceAll("{{budget}}", quote.budget)
      .replaceAll("{{destinationCountry}}", quote.destination_country);

    const transporter = buildTransporter();
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: quote.email,
      subject,
      text: personalizedBody
    });

    await pool.query(
      `INSERT INTO sent_emails (quote_id, subject, body, sent_to, sent_by_admin)
       VALUES ($1, $2, $3, $4, $5)`,
      [quote.id, subject, personalizedBody, quote.email, req.session.admin.email]
    );

    return res.json({ ok: true });
  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: "No se pudo enviar el correo",
      detail: error.message
    });
  }
});

async function startServer() {
  await initDatabase();
  await seedAdmin();

  app.listen(PORT, () => {
    console.log(`[SERVER] http://localhost:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error("[FATAL]", error.message);
  process.exit(1);
});
