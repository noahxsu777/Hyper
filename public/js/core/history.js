// Only older servers need a per-device fallback. New servers own the full history.
const lifetime = 12 * 60 * 60 * 1000
const prefix = "watch-party:recent:"
let offset = 0
export function setClock(serverTime) {
  offset = Number.isFinite(serverTime) ? serverTime - Date.now() : 0
}
export function recent(messages) {
  const now = Date.now() + offset
  return messages.filter(m => m && Number.isFinite(m.at) && m.at > now - lifetime)
}
export function readRecent(code) {
  try {
    const rows = JSON.parse(localStorage.getItem(prefix + code) || "[]")
    return recent(rows)
  } catch { return [] }
}
export function saveRecent(code, rows) {
  try {
    if (rows.length) localStorage.setItem(prefix + code, JSON.stringify(rows))
    else localStorage.removeItem(prefix + code)
  } catch { /* Storage may be disabled. The live conversation still works. */ }
}
export function mergeHistory(previous, incoming) {
  const seen = new Map()
  for (const item of [...previous, ...incoming]) seen.set(item.at + ":" + item.id, item)
  return recent([...seen.values()]).sort((a, b) => a.at - b.at)
}
function cleanup() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue
      const code = key.slice(prefix.length)
      saveRecent(code, readRecent(code))
    }
  } catch {}
}
cleanup()
setInterval(cleanup, 60000)
