// Warm the client without creating a billed VM.
let sdk
export function loadPlayer() {
  sdk ??= import("/vendor/hyperbeam.js").catch(error => {
    sdk = null
    throw error
  })
  return sdk
}

export function preparePlayer() {
  loadPlayer().catch(() => {})
}

export function economical(connection, mode) {
  if (mode === "save") return true
  if (mode === "smooth") return false
  return Boolean(connection?.saveData || ["slow-2g","2g","3g"].includes(connection?.effectiveType)
    || (connection?.downlink > 0 && connection.downlink < 3))
}

export function sessionOptions(mode) {
  return { economy: economical(navigator.connection, mode) }
}

// Quantise to even dimensions and enforce both the SDK edge and area limits.
export function streamSize(width, height, pixelRatio, maxArea, economy) {
  if (!(width > 0 && height > 0)) return null
  const budget = Math.min(maxArea || Infinity, economy ? 960 * 540 : 1280 * 720)
  const scale = Math.min(Math.max(1, Math.min(economy ? 1.5 : 2, pixelRatio || 1)),
    Math.sqrt(budget / (width * height)), 3840 / Math.max(width, height))
  const even = n => Math.max(256, Math.floor(n / 2) * 2)
  const w = even(width * scale), h = even(height * scale)
  if (w * h > budget) return null
  return [w,h]
}

// Keep the shared browser at tablet proportions even on narrow phones.
export function tabletSize(width, height, maxArea, economy) {
  if (!(width > 0 && height > 0)) return null
  const budget = Math.min(maxArea || Infinity, economy ? 960 * 540 : 768 * 1024)
  const unit = 2 * Math.floor(Math.sqrt(budget / 12) / 2)
  if (unit * 3 < 256) return null
  return width > height ? [unit * 4, unit * 3] : [unit * 3, unit * 4]
}

export function createResizer() {
  let busy = false, pending, last
  return async function resize(hb, size) {
    pending = size
    if (busy) return
    busy = true
    try {
      while (pending) {
        const [w,h] = pending
        pending = null
        const [oldWidth, oldHeight] = last || [hb.width, hb.height]
        if (Math.abs(w-oldWidth) < 16 && Math.abs(h-oldHeight) < 16) continue
        if (await hb.resize(w,h) !== false) last = [w,h]
      }
    } finally { busy = false }
  }
}

// Sample every 3s. Wait longer to raise quality than to lower it so a
// marginal connection doesn't keep changing the shared browser's viewport.
export function createPlaybackMonitor(mode, connection) {
  let reduced = economical(connection, mode)
  let previous, bad = 0, good = 0
  return {
    get reduced() { return reduced },
    sample(network, quality) {
      if (mode === "save" || mode === "instant") return false
      const frames = quality?.totalVideoFrames - previous?.totalVideoFrames
      const lost = quality?.droppedVideoFrames - previous?.droppedVideoFrames
      previous = quality
      const measured = frames >= 24 && lost >= 0 && lost <= frames
      const ratio = measured ? lost / frames : 0
      const slow = economical(network, "auto")
      const stressed = slow || ratio >= (mode === "smooth" ? .04 : .08)
      const healthy = !slow && (!network?.downlink || network.downlink >= 4) &&
        (!quality || (measured && ratio <= .015))
      bad = stressed ? bad + 1 : 0
      good = healthy ? good + 1 : 0
      if ((!reduced && bad >= 2) || (reduced && good >= 10)) {
        reduced = !reduced
        good = bad = 0
        previous = undefined
        return true
      }
      return false
    },
    resetSamples() {
      previous = undefined
      good = bad = 0
    },
  }
}
