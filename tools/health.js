module.exports = {
  meta: {
    name: "État du service",
    description: "Vérifie que le service NOVA-API répond correctement.",
    category: "Tools",
    method: ["GET"]
  },
  onStart: async ({ res }) => {
    res.json({ success: true, status: "online", service: "NOVA-API" });
  }
};
