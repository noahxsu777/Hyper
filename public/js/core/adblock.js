// Only handle newly opened tabs on known advertising domains. The server
// requests Hyperbeam's extension for filtering subresources inside pages.
const domains = [
  "infoxnet.org", "doubleclick.net", "googlesyndication.com", "googleadservices.com",
  "adnxs.com", "adsrvr.org", "popads.net", "popcash.net", "adsterra.com",
  "propellerads.com", "exoclick.com", "clickadu.com", "adform.net",
  "adroll.com", "taboola.com", "outbrain.com", "trafficjunky.net",
]

export function isAdDestination(value) {
  try {
    const url = new URL(value)
    const host = url.hostname.replace(/\.$/,"")
    return /^https?:$/.test(url.protocol) && domains.some(d => host === d || host.endsWith("." + d))
  } catch { return false }
}

function matchesHost(url, domain) {
  try {
    const host = new URL(url).hostname.replace(/[.]$/, "")
    return host === domain || host.endsWith("." + domain)
  } catch { return false }
}

// Only restore a known movie tab. Optional ad filtering controls removal.
export async function restoreMovie(tabs, url, owner) {
  if (!owner() || !matchesHost(url,"infoxnet.org")) return
  const all = await tabs.query({})
  const popup = all.find(t => t.active && matchesHost(t.url,"infoxnet.org"))
  if (!popup) return
  const movies = all.filter(t => matchesHost(t.url,"pelisjuanita.com"))
  const movie = popup.openerTabId == null && movies.length === 1
    ? movies[0] : movies.find(t => t.id === popup.openerTabId)
  if (movie && owner()) await tabs.update(movie.id,{active:true})
}

export function watchPopups(hb, enabled, onError) {
  const pending = new Map()
  const tabs = hb.tabs
  if (!tabs.onCreated?.addListener || !tabs.remove) return () => false
  function inspect(id, url) {
    const expiry = pending.get(id)
    if (!expiry) return false
    if (!enabled() || Date.now() > expiry) { pending.delete(id); return false }
    if (!isAdDestination(url)) return false
    pending.delete(id)
    Promise.resolve().then(() => {
      if (enabled()) return tabs.remove(id)
    }).catch(onError)
    return true
  }
  Promise.resolve(tabs.onCreated.addListener(tab => {
    if (!enabled() || !Number.isInteger(tab?.id)) return
    const now = Date.now()
    for (const [id,expiry] of pending) if (expiry < now) pending.delete(id)
    pending.set(tab.id,now+8000)
    inspect(tab.id,tab.pendingUrl || tab.url)
  })).catch(onError)
  return inspect
}
