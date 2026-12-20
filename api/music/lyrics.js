
const LYRICS_API = "https://nova-lyrics-api-camille-kyo30s-projects.vercel.app/api/lyrics";

module.exports.meta = {
  name: "NOVA Lyrics",
  description: "Recherche des chansons et fournit leurs informations et liens vers les paroles.",
  category: "Music",
  method: ["GET"],
  params: ["q", "title", "artist"]
};

module.exports.onStart = async function ({ req, res }) {
  res.setHeader("Access-Control-Allow-Origin", "*");

  const params = new URLSearchParams();

  for (const key of ["q", "title", "artist"]) {
    if (req.query[key]) params.set(key, String(req.query[key]));
  }

  if (!params.toString()) {
    return res.status(400).json({
      success: false,
      error: "Paramètre q, title ou artist obligatoire."
    });
  }

  try {
    const response = await fetch(
      LYRICS_API + "?" + params.toString()
    );

    const data = await response.json();
    return res.status(response.status).json(data);

  } catch {
    return res.status(502).json({
      success: false,
      error: "Service Lyrics indisponible."
    });
  }
};
