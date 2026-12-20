
const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const ROOT = __dirname;
const SETTINGS = require("./setup/settings");

app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));

app.get("/", (_req, res) => res.sendFile(path.join(ROOT, "index.html")));
app.get("/admin.html", (_req, res) => res.sendFile(path.join(ROOT, "admin.html")));

function collectApiFiles(dir, prefix = "") {
  if (!fs.existsSync(dir)) return [];
  const found = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) found.push(...collectApiFiles(full, relative));
    else if (entry.isFile() && entry.name.endsWith(".js")) found.push({ full, relative });
  }
  return found;
}

function loadApis() {
  return collectApiFiles(path.join(ROOT, "api"))
    .map(file => {
      try {
        delete require.cache[require.resolve(file.full)];
        const api = require(file.full);
        if (!api || !api.meta || typeof api.onStart !== "function") return null;
        const route = "/" + file.relative.replace(/\.js$/i, "").split(path.sep).join("/");
        return { ...api, route };
      } catch (error) {
        console.error("[NOVA API load]", file.relative, error.message);
        return null;
      }
    })
    .filter(Boolean);
}

app.get("/set", (_req, res) => {
  res.json({
    success: true,
    name: SETTINGS.name,
    operator: SETTINGS.operator,
    description: SETTINGS.description,
    version: SETTINGS.version
  });
});

app.get("/endpoints", (_req, res) => {
  const endpoints = loadApis().map(api => ({
    name: api.meta.name || api.route,
    description: api.meta.description || "",
    category: api.meta.category || "Autre",
    method: Array.isArray(api.meta.method) ? api.meta.method : ["GET"],
    path: api.route,
    params: Array.isArray(api.meta.params) ? api.meta.params : []
  }));
  res.json({ success: true, endpoints });
});

app.get("/notifications", (_req, res) => {
  const file = path.join(ROOT, "setup", "notif.json");
  try {
    const value = JSON.parse(fs.readFileSync(file, "utf8") || "[]");
    res.json({ success: true, notifications: value });
  } catch {
    res.json({ success: true, notifications: [] });
  }
});

for (const api of loadApis()) {
  const methods = (Array.isArray(api.meta.method) ? api.meta.method : ["GET"])
    .map(method => String(method).toUpperCase())
    .filter(method => ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method));
  for (const method of methods) {
    app[method.toLowerCase()](api.route, async (req, res) => {
      try {
        await api.onStart({ req, res, method, settings: SETTINGS });
      } catch (error) {
        console.error("[NOVA API error]", api.route, error);
        if (!res.headersSent) res.status(500).json({ success: false, error: "Erreur interne de l'endpoint." });
      }
    });
  }
}

require("./account")(app);
require("./admin")(app);

app.use((req, res) => {
  res.status(404).json({ success: false, error: "Endpoint introuvable.", path: req.path });
});

app.use((error, _req, res, _next) => {
  console.error("[NOVA server]", error);
  if (!res.headersSent) res.status(400).json({ success: false, error: "Requête invalide." });
});

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log("NOVA-API listening on " + port));
}

module.exports = app;
