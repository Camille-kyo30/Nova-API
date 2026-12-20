module.exports = {
  meta: {
    name: "Exemple",
    description: "Un endpoint de démonstration qui renvoie un message JSON.",
    category: "Demo",
    method: ["GET"]
  },
  onStart: async ({ req, res }) => {
    res.json({ success: true, message: "Bienvenue sur NOVA-API by MINI DEV !", query: req.query });
  }
};
