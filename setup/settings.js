module.exports = {
  name: "NOVA-API",
  operator: "MINI DEV",
  description: "API REST et espace de test développé par MINI DEV.",
  version: "1.0.0",
  // Configure NOVA_ADMIN_KEY dans les variables d’environnement de ton hébergeur.
  adminKey: process.env.NOVA_ADMIN_KEY || ""
};
