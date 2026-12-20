
const express = require("express");
const fs = require("fs");
const path = require("path");
const settings = require("./setup/settings");

const app = express();
const PORT = process.env.PORT || 4000;
const ROOT = __dirname;
const startedAt = Date.now();

app.disable("x-powered-by");
app.set("json spaces", 2);
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: false }));

app.use((req, res, next) => {
  req.startedAt = Date.now();
  res.setHeader("X-Powered-By", "NOVA-API");
  next();
});

const endpoints = [];

function scanEndpoints(folder, category = "") {
  if (!fs.existsSync(folder)) return;

  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    const full = path.join(folder, entry.name);

    if (entry.isDirectory()) {
      scanEndpoints(full, category ? category + "/" + entry.name : entry.name);
      continue;
    }

    if (!entry.isFile() || !entry.name.endsWith(".js")) continue;

    try {
      const mod = require(full);
      if (!mod.meta || typeof mod.onStart !== "function") continue;

      const name = path.basename(entry.name, ".js");
      const group = mod.meta.category || category || "Other";
      const slug = group.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const route = "/" + slug + "/" + name;

      const methods = (Array.isArray(mod.meta.method)
        ? mod.meta.method
        : [mod.meta.method || "GET"])
        .map(method => String(method).toUpperCase())
        .filter(method => ["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method));

      if (!methods.length) continue;

      app.all(route, async (req, res, next) => {
        if (!methods.includes(req.method)) {
          res.set("Allow", methods.join(", "));
          return res.status(405).json({
            success: false,
            error: "Method not allowed",
            allowed: methods
          });
        }

        try {
          await mod.onStart({ req, res });
        } catch (error) {
          next(error);
        }
      });

      endpoints.push({
        name: mod.meta.name || name,
        description: mod.meta.description || "",
        category: group,
        method: methods,
        params: Array.isArray(mod.meta.params) ? mod.meta.params : [],
        path: route
      });

      console.log("[NOVA] Loaded " + route);
    } catch (error) {
      console.error("[NOVA] Cannot load " + full + ":", error.message);
    }
  }
}

scanEndpoints(path.join(ROOT, "api"));

app.get("/endpoints", (req, res) => {
  const categories = {};
  for (const endpoint of endpoints) {
    (categories[endpoint.category] ||= []).push(endpoint);
  }

  res.json({
    success: true,
    service: settings.name,
    creator: settings.operator,
    count: endpoints.length,
    categories,
    endpoints
  });
});

app.get("/set", (req, res) => {
  res.json({
    name: settings.name,
    operator: settings.operator,
    description: settings.description,
    version: settings.version,
    uptime: Math.floor((Date.now() - startedAt) / 1000)
  });
});

app.get("/notifications", (req, res) => {
  const file = path.join(ROOT, "setup", "notif.json");

  try {
    const notifications = JSON.parse(fs.readFileSync(file, "utf8"));
    res.json({
      success: true,
      notifications: Array.isArray(notifications) ? notifications : []
    });
  } catch {
    res.json({ success: true, notifications: [] });
  }
});

app.post("/api/notification", (req, res) => {
  if (!settings.adminKey) {
    return res.status(503).json({
      success: false,
      error: "Admin key is not configured on the server."
    });
  }

  if (req.get("authorization") !== settings.adminKey) {
    return res.status(401).json({
      success: false,
      error: "Unauthorized"
    });
  }

  const message = typeof req.body.message === "string"
    ? req.body.message.trim()
    : "";

  if (!message || message.length > 500) {
    return res.status(400).json({
      success: false,
      error: "Message required (1–500 characters)."
    });
  }

  const file = path.join(ROOT, "setup", "notif.json");
  let notifications = [];

  try {
    notifications = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {}

  notifications.unshift({
    id: Date.now(),
    title: "Message de MINI DEV",
    message,
    createdAt: new Date().toISOString()
  });

  fs.writeFileSync(file, JSON.stringify(notifications.slice(0, 50), null, 2));
  res.json({ success: true });
});

app.get("/health", (req, res) => {
  res.json({
    success: true,
    status: "online",
    service: "NOVA-API",
    uptime: Math.floor(process.uptime())
  });
});

require("./account")(app);
require("./admin")(app);

app.use(express.static(ROOT));

app.get("/", (req, res) => {
  res.sendFile(path.join(ROOT, "index.html"));
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: "Endpoint not found",
    path: req.path
  });
});

app.use((error, req, res, next) => {
  console.error("[NOVA ERROR]", error);

  if (res.headersSent) return next(error);

  res.status(500).json({
    success: false,
    error: "Internal server error"
  });
});

app.listen(PORT, () => {
  console.log("NOVA-API by MINI DEV running on port " + PORT);
});
