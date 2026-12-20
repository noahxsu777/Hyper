import { resolveTxt } from "node:dns/promises"

// Sessions and presence live in one process. All Fly machines select the same
// running member before accepting an upgrade or handling a room HTTP request.
export function roomRouter({ app = process.env.FLY_APP_NAME, self = process.env.FLY_MACHINE_ID,
  lookup = resolveTxt, now = Date.now } = {}) {
  let next = 0, primary, pending
  async function refresh() {
    try {
      const rows = await lookup(`vms.${app}.internal`)
      const ids = rows.flatMap(parts => parts.join("").match(/\b[0-9a-f]{12,32}\b/gi) || [])
      if (!ids.includes(self)) throw Error("Incomplete Fly membership")
      primary = ids.sort()[0]
      next = now() + 10000
    } catch {
      next = now() + 2000
    }
  }
  return async () => {
    if (!app || !self) return null
    if (now() >= next) {
      pending ??= refresh().finally(() => { pending = null })
      await pending
    }
    if (!primary) throw Error("Waiting for Fly routing")
    return primary === self ? null : primary
  }
}
