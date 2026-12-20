// Only handle newly opened tabs on known advertising domains. The server
// requests Hyperbeam's extension for filtering subresources inside pages.
const domains = [
  "doubleclick.net", "googlesyndication.com", "googleadservices.com",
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
