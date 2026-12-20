const crypto = require("crypto");
const dns = require("dns").promises;
const net = require("net");

const SUPABASE_URL = (process.env.SUPABASE_URL || "https://ophnnrtnsrgtkmvxjfcj.supabase.co").replace(/\/$/, "");
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_NzV98fNHxOnpgAvHbgAQcg_yWTlbfE5";

function headers(extra = {}) {
  return {
    apikey: process.env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: "Bearer " + process.env.SUPABASE_SERVICE_ROLE_KEY,
    "Content-Type": "application/json",
    ...extra
  };
}

function encryptionKey() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY manquante dans Vercel.");
  return crypto.createHash("sha256").update(key).digest();
}

function encryptSecret(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv.toString("base64"), cipher.getAuthTag().toString("base64"), encrypted.toString("base64")].join(".");
}

function decryptSecret(value) {
  const [iv, tag, data] = String(value).split(".");
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([decipher.update(Buffer.from(data, "base64")), decipher.final()]).toString("utf8");
}

async function db(path, options = {}) {
  const response = await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    ...options,
    headers: headers(options.headers || {})
  });
  const body = await response.text();
  if (!response.ok) throw new Error("Erreur base de données (" + response.status + ").");
  return body ? JSON.parse(body) : null;
}

async function authenticate(req, res, next) {
  try {
    const authorization = req.get("authorization") || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!token) return res.status(401).json({ success: false, error: "Connecte-toi pour continuer." });

    const response = await fetch(SUPABASE_URL + "/auth/v1/user", {
      headers: {
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: "Bearer " + token
      }
    });
    if (!response.ok) return res.status(401).json({ success: false, error: "Session invalide. Reconnecte-toi." });
    req.accountUser = await response.json();
    next();
  } catch {
    res.status(503).json({ success: false, error: "Authentification momentanément indisponible." });
  }
}

function privateIPv4(ip) {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  return p[0] === 10 || p[0] === 127 || p[0] === 0 ||
    (p[0] === 169 && p[1] === 254) ||
    (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
    (p[0] === 192 && p[1] === 168) ||
    (p[0] === 100 && p[1] >= 64 && p[1] <= 127) || p[0] >= 224;
}

function privateIP(ip) {
  if (net.isIP(ip) === 4) return privateIPv4(ip);
  if (net.isIP(ip) === 6) {
    const value = ip.toLowerCase();
    return value === "::" || value === "::1" || value.startsWith("fc") ||
      value.startsWith("fd") || /^fe[89ab]/.test(value) ||
      value.startsWith("::ffff:127.") || value.startsWith("::ffff:10.") ||
      value.startsWith("::ffff:192.168.");
  }
  return true;
}

async function publicHttps(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new Error("URL invalide."); }
  if (url.protocol !== "https:" || url.username || url.password ||
      !url.hostname || url.hostname === "localhost" ||
      url.hostname.endsWith(".localhost") || url.hostname.endsWith(".local")) {
    throw new Error("Utilise une URL HTTPS publique, sans identifiant intégré.");
  }
  if (net.isIP(url.hostname)) {
    if (privateIP(url.hostname)) throw new Error("Adresse réseau privée interdite.");
  } else {
    const records = await dns.lookup(url.hostname, { all: true, verbatim: true });
    if (!records.length || records.some(record => privateIP(record.address))) {
      throw new Error("Cette adresse ne semble pas être un serveur public.");
    }
  }
  return url;
}

module.exports = function registerAccountRoutes(app) {
  app.use("/account", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  app.get("/account/config", (req, res) => {
    res.json({
      success: true,
      supabaseUrl: SUPABASE_URL,
      publishableKey: SUPABASE_PUBLISHABLE_KEY
    });
  });

  app.get("/account/apis", authenticate, async (req, res) => {
    try {
      const rows = await db(
        "user_apis?select=id,name,description,base_url,endpoint_path,http_method,auth_type,created_at&user_id=eq." +
        encodeURIComponent(req.accountUser.id) + "&order=created_at.desc"
      );
      res.json({ success: true, apis: rows || [] });
    } catch (error) {
      console.error("[NOVA account list]", error.message);
      res.status(503).json({ success: false, error: "Impossible de charger tes API. Vérifie la configuration Vercel." });
    }
  });

  app.post("/account/apis", authenticate, async (req, res) => {
    try {
      const {
        name, description = "", baseUrl, endpointPath = "/",
        method = "GET", authType = "none", secret = ""
      } = req.body || {};

      const cleanName = typeof name === "string" ? name.trim() : "";
      if (!cleanName || cleanName.length > 100) {
        return res.status(400).json({ success: false, error: "Donne un nom de 1 à 100 caractères." });
      }
      const base = await publicHttps(baseUrl);
      if (typeof endpointPath !== "string" || !endpointPath.startsWith("/") || endpointPath.length > 500) {
        return res.status(400).json({ success: false, error: "Chemin d'endpoint invalide." });
      }
      const verb = String(method).toUpperCase();
      if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(verb)) {
        return res.status(400).json({ success: false, error: "Méthode HTTP invalide." });
      }
      if (!["none", "bearer", "api_key"].includes(authType)) {
        return res.status(400).json({ success: false, error: "Type d'authentification invalide." });
      }
      if (authType !== "none" && (typeof secret !== "string" || !secret.trim() || secret.length > 4000)) {
        return res.status(400).json({ success: false, error: "Ajoute la clé ou le jeton de cette API." });
      }

      const inserted = await db(
        "user_apis?select=id,name,description,base_url,endpoint_path,http_method,auth_type,created_at",
        {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify([{
            user_id: req.accountUser.id,
            name: cleanName,
            description: String(description).slice(0, 500),
            base_url: base.origin,
            endpoint_path: endpointPath,
            http_method: verb,
            auth_type: authType
          }])
        }
      );
      const api = inserted[0];

      if (authType !== "none") {
        await db("user_api_secrets", {
          method: "POST",
          body: JSON.stringify([{
            api_id: api.id,
            secret_ciphertext: encryptSecret(secret.trim())
          }])
        });
      }
      res.status(201).json({ success: true, api });
    } catch (error) {
      console.error("[NOVA account create]", error.message);
      const message = error.message.includes("SUPABASE_SERVICE_ROLE_KEY")
        ? "Configuration serveur incomplète : ajoute la clé Supabase secrète dans Vercel."
        : error.message;
      res.status(400).json({ success: false, error: message });
    }
  });

  app.delete("/account/apis/:id", authenticate, async (req, res) => {
    try {
      const rows = await db(
        "user_apis?id=eq." + encodeURIComponent(req.params.id) +
        "&user_id=eq." + encodeURIComponent(req.accountUser.id) + "&select=id",
        { method: "DELETE", headers: { Prefer: "return=representation" } }
      );
      if (!rows || !rows.length) return res.status(404).json({ success: false, error: "API introuvable." });
      res.json({ success: true });
    } catch (error) {
      console.error("[NOVA account delete]", error.message);
      res.status(503).json({ success: false, error: "Suppression impossible pour le moment." });
    }
  });

  app.post("/account/apis/:id/test", authenticate, async (req, res) => {
    try {
      const rows = await db(
        "user_apis?select=id,name,base_url,endpoint_path,http_method,auth_type&id=eq." +
        encodeURIComponent(req.params.id) + "&user_id=eq." + encodeURIComponent(req.accountUser.id)
      );
      const api = rows && rows[0];
      if (!api) return res.status(404).json({ success: false, error: "API introuvable." });

      const target = await publicHttps(new URL(api.endpoint_path, api.base_url).toString());
      const requestHeaders = { Accept: "application/json" };

      if (api.auth_type !== "none") {
        const secretRows = await db(
          "user_api_secrets?select=secret_ciphertext&api_id=eq." + encodeURIComponent(api.id)
        );
        if (!secretRows || !secretRows[0]) throw new Error("Clé API introuvable.");
        const secret = decryptSecret(secretRows[0].secret_ciphertext);
        if (api.auth_type === "bearer") requestHeaders.Authorization = "Bearer " + secret;
        if (api.auth_type === "api_key") requestHeaders["x-api-key"] = secret;
      }

      const method = api.http_method;
      const options = {
        method,
        headers: requestHeaders,
        redirect: "manual",
        signal: AbortSignal.timeout(15000)
      };
      if (["POST", "PUT", "PATCH"].includes(method)) {
        options.headers["Content-Type"] = "application/json";
        options.body = JSON.stringify(req.body && req.body.body !== undefined ? req.body.body : {});
      }

      const response = await fetch(target, options);
      if (response.status >= 300 && response.status < 400) {
        return res.status(400).json({ success: false, error: "Redirection bloquée pour protéger le serveur." });
      }
      const responseText = await response.text();
      res.json({
        success: true,
        status: response.status,
        statusText: response.statusText,
        response: responseText.slice(0, 30000)
      });
    } catch (error) {
      res.status(400).json({
        success: false,
        error: error.name === "TimeoutError" ? "Délai dépassé (15 secondes)." : error.message
      });
    }
  });
};
