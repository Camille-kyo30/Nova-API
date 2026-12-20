const SUPABASE_URL = (process.env.SUPABASE_URL || "https://ophnnrtnsrgtkmvxjfcj.supabase.co").replace(/\/$/, "");
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_NzV98fNHxOnpgAvHbgAQcg_yWTlbfE5";
const ADMIN_EMAIL = "gnandekouakou710@gmail.com";

function serviceHeaders(extra = {}) {
  return {
    apikey: SUPABASE_SERVICE_ROLE_KEY,
    Authorization: "Bearer " + SUPABASE_SERVICE_ROLE_KEY,
    "Content-Type": "application/json",
    ...extra
  };
}

async function adminRequest(path, options = {}) {
  const response = await fetch(SUPABASE_URL + "/auth/v1/admin/" + path, {
    ...options,
    headers: serviceHeaders(options.headers || {})
  });
  const text = await response.text();
  if (!response.ok) throw new Error("Supabase Admin API: " + response.status);
  return text ? JSON.parse(text) : null;
}

async function dbRequest(path, options = {}) {
  const response = await fetch(SUPABASE_URL + "/rest/v1/" + path, {
    ...options,
    headers: serviceHeaders(options.headers || {})
  });
  const text = await response.text();
  if (!response.ok) throw new Error("Database API: " + response.status);
  return text ? JSON.parse(text) : null;
}

async function requireAdmin(req, res, next) {
  try {
    if (!SUPABASE_SERVICE_ROLE_KEY) {
      return res.status(503).json({ success: false, error: "La variable SUPABASE_SERVICE_ROLE_KEY manque dans Vercel." });
    }
    const auth = req.get("authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (!token) return res.status(401).json({ success: false, error: "Connecte-toi d'abord." });

    const response = await fetch(SUPABASE_URL + "/auth/v1/user", {
      headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + token }
    });
    if (!response.ok) return res.status(401).json({ success: false, error: "Session invalide. Reconnecte-toi." });

    const user = await response.json();
    if (String(user.email || "").toLowerCase() !== ADMIN_EMAIL) {
      return res.status(403).json({ success: false, error: "Accès réservé à l'administrateur MINI DEV." });
    }
    req.adminUser = user;
    next();
  } catch (error) {
    console.error("[NOVA admin auth]", error.message);
    res.status(503).json({ success: false, error: "Vérification administrateur indisponible." });
  }
}

module.exports = function registerAdminRoutes(app) {
  app.use("/admin-api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });

  app.get("/admin-api/status", requireAdmin, (req, res) => {
    res.json({ success: true, email: req.adminUser.email, role: "Administrateur" });
  });

  app.get("/admin-api/users", requireAdmin, async (req, res) => {
    try {
      const data = await adminRequest("users?page=1&per_page=100");
      const users = (data.users || []).map(user => ({
        id: user.id,
        email: user.email || "",
        created_at: user.created_at,
        last_sign_in_at: user.last_sign_in_at,
        banned_until: user.banned_until || null
      }));
      res.json({ success: true, users });
    } catch (error) {
      console.error("[NOVA admin users]", error.message);
      res.status(503).json({ success: false, error: "Impossible de charger les comptes." });
    }
  });

  app.get("/admin-api/apis", requireAdmin, async (req, res) => {
    try {
      const apis = await dbRequest("user_apis?select=id,user_id,name,description,base_url,endpoint_path,http_method,auth_type,created_at&order=created_at.desc");
      res.json({ success: true, apis: apis || [] });
    } catch (error) {
      console.error("[NOVA admin apis]", error.message);
      res.status(503).json({ success: false, error: "Impossible de charger les API enregistrées." });
    }
  });

  app.delete("/admin-api/apis/:id", requireAdmin, async (req, res) => {
    try {
      const rows = await dbRequest("user_apis?id=eq." + encodeURIComponent(req.params.id) + "&select=id", {
        method: "DELETE",
        headers: { Prefer: "return=representation" }
      });
      if (!rows || !rows.length) return res.status(404).json({ success: false, error: "API introuvable." });
      res.json({ success: true });
    } catch (error) {
      console.error("[NOVA admin delete api]", error.message);
      res.status(503).json({ success: false, error: "Suppression impossible." });
    }
  });

  app.post("/admin-api/users/:id/suspend", requireAdmin, async (req, res) => {
    try {
      if (req.params.id === req.adminUser.id) return res.status(400).json({ success: false, error: "Tu ne peux pas suspendre ton propre compte." });
      await adminRequest("users/" + encodeURIComponent(req.params.id), {
        method: "PUT",
        body: JSON.stringify({ ban_duration: "876000h" })
      });
      res.json({ success: true });
    } catch (error) {
      console.error("[NOVA admin suspend]", error.message);
      res.status(503).json({ success: false, error: "Suspension impossible." });
    }
  });

  app.post("/admin-api/users/:id/restore", requireAdmin, async (req, res) => {
    try {
      if (req.params.id === req.adminUser.id) return res.status(400).json({ success: false, error: "Action non nécessaire sur ton compte." });
      await adminRequest("users/" + encodeURIComponent(req.params.id), {
        method: "PUT",
        body: JSON.stringify({ ban_duration: "none" })
      });
      res.json({ success: true });
    } catch (error) {
      console.error("[NOVA admin restore]", error.message);
      res.status(503).json({ success: false, error: "Réactivation impossible." });
    }
  });
};
