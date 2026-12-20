
const meta = {
  name: "Gemini AI",
  description: "Discute avec Gemini depuis NOVA-API.",
  category: "AI",
  method: ["POST"],
  params: ["prompt"]
};

async function onStart({ req, res }) {
  const prompt = req.body?.prompt;

  if (!prompt || typeof prompt !== "string") {
    return res.status(400).json({
      ok: false,
      error: "Le prompt est obligatoire."
    });
  }

  const token = process.env.GEMINI_APP_API_TOKEN;

  if (!token) {
    return res.status(503).json({
      ok: false,
      error: "Token Gemini non configuré."
    });
  }

  try {
    const response = await fetch(
      "https://gemini-api-yaha-dpi9pw2lv-camille-kyo30s-projects.vercel.app/api/gemini",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + token
        },
        body: JSON.stringify({ prompt })
      }
    );

    const data = await response.json();
    return res.status(response.status).json(data);

  } catch (error) {
    return res.status(502).json({
      ok: false,
      error: "Erreur de connexion à Gemini."
    });
  }
}

module.exports = { meta, onStart };
