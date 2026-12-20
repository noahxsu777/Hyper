/**
 * Client half of the room socket: presence, chat and "the browser just opened".
 * Reconnects on its own, because a dropped socket should not end the film.
 */

export function connectParty({ code, name, clientId, onEvent }) {
  // Static Vercel deployments use the same long-lived hub as the Fly frontend.
  const url = location.hostname.endsWith(".vercel.app") ? "wss://hyper-gt9mvq.fly.dev/ws" : `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`

  let socket = null
  let closed = false
  let joined = false
  let modern = false
  let attempt = 0
  let retryTimer, deadline, pulse
  let currentName = name
  const events = new AbortController()
  const listen = (target, event, handler) =>
    target.addEventListener(event, handler, { signal: events.signal })

  function reset() {
    clearTimeout(retryTimer)
    clearTimeout(deadline)
    clearTimeout(pulse)
    joined = false
    const old = socket
    socket = null
    old?.close()
  }

  function retry() {
    if (closed) return
    reset()
    onEvent({ type: "status", status: "reconnecting" })
    retryTimer = setTimeout(open, Math.min(6000, 400 * 2 ** attempt++) + Math.random() * 250)
  }

  function send(payload) {
    if (!joined || socket?.readyState !== WebSocket.OPEN) return false
    socket.send(JSON.stringify(payload))
    return true
  }

  function check(sync = false) {
    if (closed || document.hidden) return
    // Older hubs can return a snapshot via an idempotent join on this socket.
    const request = modern ? { type: sync ? "sync" : "pulse" }
      : { type: "join", code, name: currentName, clientId }
    if (!send(request)) {
      if (socket?.readyState !== WebSocket.CONNECTING) open()
      return
    }
    clearTimeout(pulse)
    clearTimeout(deadline)
    deadline = setTimeout(retry, 4500)
  }

  function open() {
    if (closed) return
    reset()
    const ws = socket = new WebSocket(url)
    deadline = setTimeout(retry, 9000)
    ws.onopen = () => {
      if (ws !== socket) return
      ws.send(JSON.stringify({ type: "join", code, name: currentName, clientId }))
    }
    ws.onmessage = ({ data }) => {
      if (ws !== socket) return
      let event
      try { event = JSON.parse(data) } catch { return }
      if (event.type === "welcome" || event.type === "pulse") {
        clearTimeout(deadline)
        clearTimeout(pulse)
        if (event.type === "welcome") modern = event.protocol >= 2
        pulse = setTimeout(check, modern ? 12000 : 45000)
        if (event.type === "pulse") return
        attempt = 0
        joined = true
      }
      onEvent(event)
    }
    ws.onclose = ({ code }) => {
      if (ws !== socket) return
      if (code === 4001) {
        close()
        onEvent({ type: "replaced" })
      } else retry()
    }
    ws.onerror = () => { if (ws === socket) retry() }
  }

  function close() {
    closed = true
    events.abort()
    reset()
  }

  const resume = () => {
    if (document.hidden) return
    if (joined) check(true)
    else if (!socket) open()
  }
  listen(document, "visibilitychange", resume)
  listen(window, "pageshow", resume)
  listen(window, "online", resume)
  listen(window, "offline", retry)
  listen(window, "pagehide", reset)
  open()

  return {
    chat: (text) => send({ type: "chat", text }),
    sticker: (id) => send({ type: "sticker", id }),
    gif: (gif) => send({ type: "gif", url: gif.url, width: gif.width, height: gif.height }),
    audio: (patch) => send({ type: "audio", ...patch }),
    app: (payload) => send({ type: "app", ...payload }),
    setRole: (targetId, role) => send({ type: "role", targetId, role }),
    kick: (targetId) => send({ type: "kick", targetId }),
    lock: (locked) => send({ type: "lock", locked }),
    rename(next) {
      currentName = next
      send({ type: "rename", name: next })
    },
    leave: () => { send({type:"leave"}); close() },
    close,
    sync: resume,
    reconnect: open,
    earlier: before => send({ type: "earlier", before }),
    ready: (ready) => send({ type: "ready", ready }),
  }
}
