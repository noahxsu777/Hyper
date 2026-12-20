import { GiphyClient } from "../server/giphy.js"

const giphy = new GiphyClient(process.env.GIPHY_API_KEY)

export default async function gifs(req, res) {
  if (req.method !== "GET") return res.status(405).end()
  const query = String(req.query.q ?? "").trim().slice(0, 80)
  const offset = Math.max(0, Math.min(500, Number(req.query.offset) || 0))
  try {
    const gifs = query ? await giphy.search(query, offset) : await giphy.trending(offset)
    res.setHeader("Cache-Control", "private, no-store")
    res.status(200).json({ gifs })
  } catch (error) {
    const status = error.status === 429 ? 429 : 502
    res.status(status).json({ error: status === 429 ? "Límite de GIFs alcanzado. Inténtalo más tarde." : "No se pudo consultar GIPHY." })
  }
}
