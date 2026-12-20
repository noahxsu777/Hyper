import { watchPopups, restoreMovie } from "./core/adblock.js"
import { createPlaybackMonitor, loadPlayer, preparePlayer, sessionOptions, createResizer, streamSize, tabletSize } from "./core/playback.js"
/**
 * ZyraxPlay.
 *
 * Everyone in the room looks at the same Chromium — a virtual computer running
 * on Hyperbeam, streamed here over WebRTC — while presence and chat travel over
 * our own WebSocket. Open a film in the shared browser and it plays for the
 * whole room at once, because there is only one browser.
 */

import { $, clamp, fill, h } from "./core/dom.js"
import { icon } from "./core/icons.js"
import { api, normalizeCode, prettyHost, setRoomToken, toUrl } from "./core/api.js"
import { mergeHistory, readRecent, recent, saveRecent, setClock } from "./core/history.js"
import { connectParty } from "./core/party.js"
import { colourFor, initialsFor, set, state } from "./core/store.js"
import { browserApps, initApps, currentVideo, openVideoSheet, launchApp, cancelIntro, openAppsGallery, renderActivity, setAppVolume, showCue } from "./apps.js"

/* --------------------------------------------------------------------------
   Where films live. The DRM ones are flagged honestly further down.
   -------------------------------------------------------------------------- */

const SERVICES = [
  ...browserApps.map(app => ({ ...app, label:app.name })),
  { label: "YouTube", url: "https://www.youtube.com", id: "youtube", tone: "#ff0033" },
  { label: "Twitch", url: "https://www.twitch.tv", id: "twitch", tone: "#9146ff" },
  { label: "Archive", url: "https://archive.org/details/feature_films", id: "archive", tone: "#3b7dd8" },
  { label: "Vimeo", url: "https://vimeo.com", id: "vimeo", tone: "#17d5ff" },
  { label: "Plex", url: "https://watch.plex.tv", id: "plex", tone: "#e5a00d" },
  { label: "Netflix", url: "https://www.netflix.com", id: "netflix", tone: "#e50914", drm: true },
  { label: "Prime Video", url: "https://www.primevideo.com", id: "prime", tone: "#00a8e1", drm: true },
  { label: "Disney+", url: "https://www.disneyplus.com", id: "disney", tone: "#113ccf", drm: true },
]

/* --------------------------------------------------------------------------
   App state
   -------------------------------------------------------------------------- */

const els = {
  app: $("#app"),
  topbar: $("#topbar"),
  stage: $("#stage"),
  screen: $("#screen"),
  mount: $("#screenMount"),
  badge: $("#screenBadge"),
  overlay: $("#screenOverlay"),
  controls: $("#controls"),
  panel: $("#panel"),
  sheets: $("#sheets"),
  toasts: $("#toasts"),
  lobby: $("#lobby"),
}

const room = {
  config: null,
  socket: null,
  status: "connecting",
  you: null,
  viewers: [],
  messages: [],
  tab: "chat",
  hb: null,
  starting: false,
  currentUrl: "",
  /** Stickers the server allows, delivered on join. */
  stickers: [],
  /** Chat commands the server understands, delivered on join. */
  commands: [],
  /** Which room we are in. */
  code: null,
  locked: false,
  /** Who runs the room, and what we are allowed to do in it. */
  ownerId: null,
  role: "guest",
  /** What proves that role to the HTTP routes. */
  token: null,
  /** The film's own volume, shared by the whole room. */
  audio: { volume: 100, muted: false },
  /** Last state the Hyperbeam stream reported. */
  connection: "idle",
  /** What the screen shows instead of the browser: app, game, or nothing. */
  activity: null,
}

const isOwner = () => room.role === "owner"
/** Owners and moderators drive the film and remove people. */
const canModerate = () => room.role === "owner" || room.role === "moderator"

/* The apps live inside the screen: same rectangle as the shared browser. */
const appHost = h("div.appview", { hidden: true })
const cueLayer = h("div.cue-layer", { hidden: true })
els.screen.append(appHost, cueLayer)

initApps({
  openBrowserApp, openNetflix, searchService, currentApp:()=>room.activity?.kind,
  container: appHost,
  cueLayer,
  send: (payload) => room.socket?.app(payload),
  canModerate,
  you: () => room.you,
  code: () => room.code,
  token: () => room.token,
  sheet: (build) => sheet(build),
  toast: (options) => toast(options),
  browserLive: () => Boolean(room.hb || room.starting),
})

/** An app owns the screen, or gives it back to the idle overlay. */
function renderActivityView() {
  renderActivity(room.activity)
  renderTopbar()
  // The controls bar swaps shape with the screen's owner (browser vs app).
  renderControls()
  if (room.activity) {
    els.overlay.hidden = true
    els.badge.hidden = true
  } else if (!room.hb && !room.starting) {
    showIdle()
  }
}

const ROLE_LABEL = { owner: "Anfitrión", moderator: "Moderador", guest: "Invitado" }

/* --------------------------------------------------------------------------
   System UI
   -------------------------------------------------------------------------- */

function toast({ title, text, glyph = "info", color = "var(--accent)", duration = 3600 } = {}) {
  const node = h(
    "div.toast",
    null,
    h("div.toast__icon", { style: { background: color }, html: icon(glyph, { size: 16 }) }),
    h(
      "div",
      { style: { minWidth: 0 } },
      title && h("div.toast__title", { text: title }),
      text && h("div.toast__text", { text }),
    ),
  )
  els.toasts.append(node)
  const dismiss = () => {
    if (!node.isConnected) return
    node.dataset.closing = "true"
    setTimeout(() => node.remove(), 220)
  }
  setTimeout(dismiss, duration)
  return dismiss
}

function navPulse() {
  if (state.navVibration !== false) navigator.vibrate?.(14)
}

function enableDrawer(card, close) {
  const handle = h("button.drawer-handle", {
    type:"button", "aria-label":"Ajustar altura del panel", "aria-expanded":"true",
  })
  const header = h("div.drawer-head", null, handle)
  const body = h("div.drawer-body")
  if (card.firstElementChild?.matches(".sheet__title")) header.append(card.firstElementChild)
  body.append(...card.childNodes)
  card.append(header, body)
  card.classList.add("drawer")
  let drag, half = false, suppressClick = false

  function settle(reduced) {
    half = reduced
    card.removeAttribute("data-dragging")
    card.style.removeProperty("max-height")
    card.style.removeProperty("translate")
    card.dataset.half = String(half)
    handle.setAttribute("aria-expanded", String(!half))
  }

  header.onpointerdown = e => {
    if (e.target.closest("button:not(.drawer-handle)") || !e.isPrimary || e.button !== 0 || !matchMedia("(max-width:900px)").matches) return
    suppressClick = false
    drag = { id:e.pointerId, start:e.clientY, height:card.offsetHeight, last:e.clientY, time:e.timeStamp, speed:0 }
    e.target.setPointerCapture(e.pointerId)
  }
  header.onpointermove = e => {
    if (drag?.id !== e.pointerId) return
    const delta = e.clientY - drag.start
    if (!suppressClick && Math.abs(delta) < 4) return
    suppressClick = true
    card.dataset.dragging = "true"
    const remaining = drag.height - delta
    card.style.maxHeight = Math.min(innerHeight * .9, Math.max(96, remaining)) + "px"
    card.style.translate = "0 " + Math.max(0, 96 - remaining) + "px"
    if (e.timeStamp > drag.time) drag.speed = (e.clientY - drag.last) / (e.timeStamp - drag.time)
    drag.last = e.clientY
    drag.time = e.timeStamp
  }
  header.onpointerup = e => {
    if (drag?.id !== e.pointerId) return
    const { start, height, speed, time } = drag
    drag = null
    if (!suppressClick) return
    const distance = e.clientY - start
    const flick = e.timeStamp - time < 90 && Math.abs(distance) > 42
    if (height - distance < Math.min(165,height*.43) || (flick && speed > 1.1 && distance > 0)) {
      card.removeAttribute("data-dragging")
      card.style.translate = "0 110%"
      card.inert = true
      setTimeout(close, matchMedia("(prefers-reduced-motion:reduce)").matches ? 0 : 200)
    } else {
      settle(distance > 0 ? half || distance > height*.21 : half && distance > -40)
    }
  }
  header.onpointercancel = header.onlostpointercapture = e => {
    if (drag?.id === e.pointerId) { drag = null; settle(half) }
  }
  handle.onclick = e => {
    if (!suppressClick || e.detail === 0) settle(!half)
    suppressClick = false
  }
  handle.onkeydown = e => {
    if (e.key === "Escape") close()
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault()
      settle(e.key === "ArrowDown")
    }
  }
}

/** Modal sheet. `build(close)` returns the card's children. */
function sheet(build, { dismissable = true } = {}) {
  const backdrop = h("div.sheet")
  const lifetime = new AbortController()
  const close = () => { lifetime.abort(); backdrop.remove() }
  const card = h("div.sheet__card")
  backdrop.append(card)
  if (dismissable) {
    window.addEventListener("keydown", e => {
      if (e.key !== "Escape" || els.sheets.lastElementChild !== backdrop) return
      e.stopImmediatePropagation()
      close()
    }, {capture:true, signal:lifetime.signal})
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) close()
    })
  }
  fill(card, build(close, lifetime.signal))
  if (dismissable) enableDrawer(card, close)
  els.sheets.append(backdrop)
  return close
}

/* --------------------------------------------------------------------------
   Top bar
   -------------------------------------------------------------------------- */

function renderTopbar() {
  const live = room.status !== "connected" ? "connecting" : room.starting ? "connecting" : "true"
  const statusText = room.status === "reconnecting" ? "Reconectando…" : room.hb
    ? "En vivo"
    : room.status === "connected" ? "En línea" : "Conectando…"

  const count = room.viewers.length
  const faces = room.viewers.slice(0, 4).map((viewer) =>
    h("span", {
      text: initialsFor(viewer.name),
      title: viewer.name,
      style: { background: colourFor(viewer.id + viewer.name) },
    }),
  )
  if (count > 4) {
    faces.push(h("span", { text: `+${count - 4}`, style: { background: "var(--fill)" } }))
  }

  fill(
    els.topbar,
    h("button.room-back", {
      "aria-label": "Volver al inicio", html: icon("chevron-left", {size: 21}),
      onClick: () => sheet(close => [
        h("h2.sheet__title", { text: "¿Salir de la sala?" }),
        canReleaseLegacy() && h("button.btn", { text:"Cerrar navegador y salir", onClick:releaseAndLeave }),
        h("button.btn", { text: "Salir", onClick: leavePlayback }),
        h("button.btn", { text: "Cancelar", dataset: { tone: "quiet" }, onClick: close })
      ])
    }),
    h(
      "div.topbar__titles",
      null,
      h(
        "div.topbar__name",
        null,
        h("span", { text: "Sala " }),
        h("span.topbar__code", { text: room.code ?? "" }),
        room.locked ? h("span", { html: icon("lock", { size: 13 }), title: "Sala cerrada" }) : null,
      ),
      h(
        "div.topbar__sub",
        null,
        h("span.dot", { dataset: { live } }),
        h("span", { text: `${statusText} · ${count} ${count === 1 ? "persona" : "personas"}` }),
        h("span.tag", {
          dataset: { tone: isOwner() ? "ok" : room.role === "moderator" ? "accent" : "" },
          text: ROLE_LABEL[room.role],
        }),
      ),
    ),
    h("button.faces", { "aria-label": "Ver participantes", onClick: () => {
      set({ theatre: false })
      els.app.dataset.theatre = "false"
      room.tab = "people"
      renderPanel()
    } }, ...faces),
    h("button.pill-btn", {
      type: "button",
      "aria-label": "Invitar",
      html: `${icon("share", { size: 16 })}<span>Invitar</span>`,
      onClick: invite,
    }),
    h("button.icon-btn.header-settings", {
      type: "button",
      "aria-label": "Ajustes de la sala",
      html: icon("gear", { size: 19 }),
      onClick: openSettings,
    }),
  )
}

function roomUrl() {
  return `${location.origin}/${room.code ?? ""}`
}

function invite() {
  const url = roomUrl()
  sheet((close) => [
    h("div.sheet__title", { text: "Invita a la sala" }),
    h("div.sheet__text", { text: "Comparte el código, o el enlace directo." }),
    h("div.code-display", { text: room.code ?? "—" }),
    navigator.share && h("button.btn", {
      text: "Compartir invitación",
      onClick: async () => {
        try {
          await navigator.share({ title: "ZyraxPlay", text: "Entra a mi sala " + room.code, url })
          close()
        } catch (error) {
          if (error.name !== "AbortError") toast({ title: "Puedes copiar el enlace" })
        }
      },
    }),
    h("input.field", {
      value: url,
      readonly: true,
      onFocus: (event) => event.target.select(),
    }),
    h("button.btn", {
      type: "button",
      text: "Copiar enlace",
      onClick: () => {
        if (!navigator.clipboard) return toast({ title: "Selecciona y copia el enlace", text: url })
        navigator.clipboard
          ?.writeText(url)
          .then(() => {
            close()
            toast({ title: "Enlace copiado", text: url, glyph: "share" })
          })
          .catch(() => toast({ title: "Copia el enlace a mano", text: url }))
      },
    }),
    room.locked
      ? h("div.sheet__text", {
          text: "Ojo: la sala está cerrada, así que nadie nuevo podrá entrar aunque tenga el enlace.",
        })
      : null,
    h("button.btn", { type: "button", dataset: { tone: "quiet" }, text: "Cerrar", onClick: close }),
  ])
}

/* --------------------------------------------------------------------------
   Stage
   -------------------------------------------------------------------------- */

function showOverlay(nodes) {
  els.overlay.hidden = false
  fill(els.overlay, h("div.overlay__inner", null, ...nodes.filter(Boolean)))
}

function serviceFor(url) {
  try {
    const { protocol, hostname } = new URL(url)
    if (protocol !== "https:") return
    return SERVICES.find(service => {
      const domain = new URL(service.url).hostname.replace(/^(www|watch)\./, "")
      return hostname === domain || hostname.endsWith("." + domain)
    })
  } catch { return undefined }
}

const splashLogo = h("img", { alt: "" })
const reveal = h("button.splash-reveal", { text: "Mostrar navegador", onClick: hideSplash })
const splash = h("div.brand-splash", { hidden: true }, splashLogo, h("div.brand-progress"), reveal)
const backToRoom = h("button.solo-back", {
  "aria-label": "Volver a la sala", html: icon("collapse", {size:21}), onClick: leaveSolo,
})
els.screen.append(splash, backToRoom)
let splashTimer, frameTimer, pendingService, streamPlaying = false, tabReady = false

function enterSolo() {
  els.app.dataset.solo = "true"
  applyFullscreenState(true)
  if (!document.fullscreenElement && navigator.userActivation?.isActive) {
    document.documentElement.requestFullscreen?.().then(() => {
      if (!els.app.dataset.solo && document.fullscreenElement) return document.exitFullscreen()
    }).catch(() => {})
  }
}

function leaveSolo() {
  if (els.app.dataset.solo !== "true") return
  applyFullscreenState(false)
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
}

function hideSplash() {
  clearTimeout(splashTimer)
  clearTimeout(frameTimer)
  pendingService = null
  splash.hidden = true
}

function showSplash(service) {
  cancelIntro()
  hideSplash()
  if (!service) return
  pendingService = service
  tabReady = false
  splashLogo.src = service.logo || (service.id === "zyraxplay-192" ? "/zyraxplay-192.png" : "/" + service.id + ".svg")
  splashLogo.alt = "Abriendo " + service.label
  splash.style.setProperty("--accent-load", service.tone)
  splash.hidden = false
  reveal.hidden = true
  // A slow connection must never automatically expose the provider's intro.
  splashTimer = setTimeout(() => { reveal.hidden = false }, 15000)
}

function checkStream() {
  clearTimeout(frameTimer)
  if (!pendingService || !streamPlaying || !tabReady) return
  const launch = pendingService
  const video = els.mount.shadowRoot?.querySelector("video") || els.mount.querySelector("video")
  const ready = () => {
    if (launch !== pendingService || !streamPlaying || !tabReady) return
    clearTimeout(frameTimer)
    frameTimer = setTimeout(hideSplash, 450)
  }
  // Some SDK versions render on a canvas instead of a native video.
  if (video?.requestVideoFrameCallback && !video.paused) video.requestVideoFrameCallback(ready)
  else ready()
}

function showJoining(service) {
  if (service?.id === "netflix") enterSolo()
  showSplash(service || {id:"zyraxplay-192", label:"ZyraxPlay", tone:"#916aff"})
  if (!service) tabReady = true
}

function observeTab(url, status) {
  const actual = serviceFor(url)
  if (actual && pendingService?.id === "zyraxplay-192") {
    if (actual.id === "netflix") enterSolo()
    showSplash(actual)
  }
  if (!pendingService || actual !== pendingService) return
  tabReady = status !== "loading"
  checkStream()
}

function openNetflix(url = "https://www.netflix.com") {
  sheet(close => [
    h("h2.sheet__title", { text: "Netflix" }),
    h("p.overlay__note", { text: "Todos verán la pantalla compartida. No escribas contraseñas ni datos personales. Netflix puede bloquear la reproducción." }),
    h("button.btn", { text: "Abrir en la sala", disabled: !room.hb && !room.config?.configured,
      onClick: () => { close(); enterSolo(); start(url) } }),
    !room.hb && url === "https://www.netflix.com" && h("button.btn", { text: "Sincronizar por separado", onClick: () => {
      close()
      launchApp("netflix")
    } }),
    h("button.btn", { text: "Cancelar", dataset: { tone: "quiet" }, onClick: close }),
  ])
}

function deviceLink(app) {
  return h("a.btn",{href:app.url,target:"_blank",rel:"noopener noreferrer",
    text:"Abrir solo en mi dispositivo",dataset:{tone:"quiet"}})
}

function openBrowserApp(app) {
  sheet(close => [
    h("h2.sheet__title.yt-title",null,h("img",{src:app.logo,alt:""}),app.name),
    h("p.sheet__text",{text:"Toda la sala verá este sitio. Evita ingresar contraseñas o datos personales."}),
    h("button.btn",{text:"Abrir en la sala",disabled:!room.hb && !room.config?.configured,
      onClick:()=>{close();start(app.url)}}),
    deviceLink(app),
    h("p.sheet__text",{text:"En tu dispositivo se abre fuera de la sala, sin sincronización ni consumo de Hyperbeam."}),
    h("button.btn",{text:"Cancelar",dataset:{tone:"quiet"},onClick:close}),
  ])
}

function searchService(id) {
  if (!room.hb && id === "youtube") return openVideoSheet()
  if (!room.hb && id === "twitch") return pickChannel()
  const service = SERVICES.find(s=>s.id === id)
  if (!service) return
  if (id === "disney") return start(service.url + "/search")
  const site = browserApps.some(app => app.id === id) && new URL(service.url).hostname.replace(/^www[.]/,"")
  const paths = {
    netflix:"/search?q=", youtube:"/results?search_query=", twitch:"/search?term=",
    archive:"/search?query=", vimeo:"/search?q=", plex:"/search?q=", prime:"/search?phrase=",
  }
  sheet(close => {
    const field = h("input.field",{type:"search","aria-label":"Buscar en "+service.label,
      placeholder:"Escribe un título",enterkeyhint:"search",required:true})
    queueMicrotask(()=>field.focus({preventScroll:true}))
    return [
      h("h2.sheet__title.yt-title",null,h("img",{src:service.logo || "/"+id+".svg",alt:""}),service.label),
      h("form.ytpick",{onSubmit:e=>{
        e.preventDefault()
        const q=field.value.trim()
        if (!q) return field.focus()
        const url = site
          ? "https://www.google.com/search?q=" + encodeURIComponent("site:" + site + " " + q)
          : new URL(service.url).origin + paths[id] + encodeURIComponent(q)
        close()
        if (id === "netflix") openNetflix(url)
        else start(url)
      }},field,h("button.btn",{type:"submit","aria-label":"Buscar",html:icon("search",{size:22})})),
      h("p.sheet__text",{text:site ? "Toda la sala verá los resultados de Google para " + site + "." : "Los resultados se mostrarán en el navegador compartido."}),
      h("button.btn",{text:"Cancelar",dataset:{tone:"quiet"},onClick:close}),
    ]
  })
}

function servicesGrid(close) {
  return h("div.services",null,...SERVICES.map(service =>
    h("div.service-pair",null,
      h("button.service",{type:"button",onClick:()=>{
        close()
        if (browserApps.some(app => app.id === service.id)) openBrowserApp(service)
        else if (service.id === "netflix") openNetflix()
        else start(service.url)
      }},h("img.service__dot",{src:service.logo || "/"+service.id+".svg",alt:""}),service.label),
      h("button.app-search",{type:"button","aria-label":"Buscar en "+service.label,
        html:icon("search",{size:19}),onClick:()=>{close();searchService(service.id)}}))))
}

function quickService(id,label) {
  return h("div.quick-service",null,
    h("button",{onClick:()=>launchApp(id)},h("img",{src:"/"+id+".svg",alt:"",width:20,height:18}),label),
    h("button.app-search",{"aria-label":"Buscar en "+label,html:icon("search",{size:17}),onClick:()=>searchService(id)}))
}

function pickChannel() {
  sheet(close => {
    const input = h("input.field", { placeholder: "Canal o enlace de Twitch", "aria-label": "Canal de Twitch", autocapitalize: "off" })
    function play() {
      const channel = input.value.trim()
      if (!channel) return input.focus()
      if (!/^[a-z0-9_]{3,25}$/i.test(channel.replace(/^.*twitch\.tv\//i,"").split(/[/?#]/)[0])) {
        input.setCustomValidity("Escribe un canal o enlace de Twitch válido.")
        input.reportValidity()
        return
      }
      room.socket.app({ action: room.activity?.kind === "twitch" ? "channel" : "open", app:"twitch", channel })
      close()
    }
    input.oninput = () => input.setCustomValidity("")
    input.onkeydown = e => { if (e.key === "Enter") play() }
    return [h("h2.sheet__title", { text: "Twitch" }), input,
      h("button.btn", { text: "Ver canal", onClick: play }),
      h("button.btn", { text: "Cancelar", dataset: { tone: "quiet" }, onClick: close })]
  })
}

function showIdle(note) {
  hideSplash()
  leaveSolo()
  if (room.activity) {
    els.overlay.hidden = true
    return
  }
  const owner = room.viewers.find(v => v.id === room.ownerId)?.name
  const connected = room.status === "connected"
  const host = canModerate() && connected
  showOverlay([
    h("div.cinema",
      null,
      h("div.cinema__stars"),
      h("div.cinema__moon"),
      h("div.cinema__ridge"),
      h("div.cinema__copy", null,
        h("div.cinema__label", null, h("img", {src:"/zyraxplay-192.png",alt:"",width:24,height:24}), "ZYRAXPLAY"),
        h("h1", { text: !connected ? "Conectando…" : host ? "¿Qué vemos hoy?" : "Sala de espera" }),
        host ? h("div.cinema__actions", null,
          quickService("youtube","YouTube"),
          quickService("twitch","Twitch"),
          room.config?.configured && h("button", {
            "aria-label":"Abrir navegador", onClick: () => start(), html: icon("globe",{size:17}) + "<span>Navegar</span>",
          }))
        : h("p", { text: connected ? (owner || "El anfitrión") + " elegirá el video." : "Sincronizando la sala" }),
        note && h("small", {text:note})
      )
    ),
  ])
}

function showLoading(text) {
  showOverlay([h("div.spinner"), h("p.overlay__note", { text })])
}

function showError(error, startUrl) {
  const app = browserApps.find(item => item.url === startUrl)
  const full = /active VM limit|concurrent sessions/i.test(error.message)
  hideSplash()
  leaveSolo()
  showOverlay([
    h("h1.overlay__title", { text: "No se pudo abrir" }),
    h("p.overlay__note", { text: full ? "Todos los navegadores compartidos están ocupados. Puedes seguir en la sala y reintentar más tarde." : error.message }),
    ...(app ? [deviceLink(app)] : []),
    h("button.overlay__cta", {
      type: "button",
      html: `${icon("reload", { size: 21 })}<span>Reintentar</span>`,
      onClick: () => start(startUrl),
    }),
    h("button.resume", { text:"Volver a la sala", onClick: () => showIdle() }),
  ])
}

/* --------------------------------------------------------------------------
   Controls
   -------------------------------------------------------------------------- */

const addressInput = h("input", {
  type: "text",
  placeholder: "Pega un enlace o busca algo",
  autocomplete: "off",
  autocapitalize: "off",
  spellcheck: "false",
  "aria-label": "Dirección",
})

/** Most players answer to the same keys, so this is our transport bar. */
function historyButton(method, label, glyph) {
  return h("button.nav-page",{type:"button","aria-label":label,html:icon(glyph,{size:18}),
    onClick:async()=>{
      if (!room.hb || !canModerate()) return
      try { await room.hb.tabs[method]() }
      catch { toast({title:"No hay otra página en esa dirección"}) }
    }})
}

function tapKey(key) {
  if (!room.hb || !canModerate()) return
  room.hb.sendEvent({ type: "keydown", key })
  room.hb.sendEvent({ type: "keyup", key })
}

/* --------------------------------------------------------------------------
   Volume: yours alone, and the room's
   -------------------------------------------------------------------------- */

const volumePopover = h("div.popover.popover--volume", { hidden: true })

/**
 * Push the room's volume towards `target`.
 *
 * There is no API for the volume inside the virtual browser, so this nudges the
 * player with the arrow keys, which move in 5% steps on YouTube, Twitch and
 * Vimeo. Only the viewer who moved the control sends the keys — everyone else
 * just updates their slider, or the volume would move once per person.
 */
function driveRoomVolume(target) {
  const steps = Math.round((target - room.audio.volume) / 5)
  const key = steps > 0 ? "ArrowUp" : "ArrowDown"
  for (let i = 0; i < Math.abs(steps); i++) tapKey(key)
}

/** Muting the tab is exact: Chromium's own tabs API does it for the whole room. */
function driveRoomMute(muted) {
  room.hb?.tabs.update({ muted }).catch((error) => {
    console.warn("[party] no se pudo silenciar la pestaña", error)
    toast({
      title: "No se pudo silenciar",
      text: "El navegador compartido no aceptó la orden.",
      color: "var(--orange)",
    })
  })
}

function renderVolumePopover() {
  const line = ({ label, note, value, muted, disabled, onValue, onMute }) => {
    const readout = h("span.vol__value", { text: muted ? "—" : `${Math.round(value)}%` })
    return h(
      "div.vol__row",
      null,
      h("div.vol__label", { text: label }),
      h(
        "div.vol__line",
        null,
        h("button.vol__mute", {
          type: "button",
          "aria-label": muted ? "Activar sonido" : "Silenciar",
          dataset: { on: String(muted) },
          disabled,
          html: icon(muted ? "speaker-off" : "speaker", { size: 17 }),
          onClick: () => onMute(!muted),
        }),
        h("input", {
          type: "range",
          min: "0",
          max: "100",
          value: String(Math.round(value)),
          "aria-label": label,
          disabled,
          onInput: (event) => {
            const next = Number(event.target.value)
            readout.textContent = `${next}%`
            onValue(next)
          },
        }),
        readout,
      ),
      note ? h("p.vol__note", { text: note }) : null,
    )
  }

  fill(
    volumePopover,
    h(
      "div.popover__head",
      null,
      h("span", { text: "Volumen" }),
      h("button.popover__close", {
        type: "button",
        "aria-label": "Cerrar",
        html: icon("x", { size: 15 }),
        onClick: closeVolume,
      }),
    ),
    line({
      label: "Solo para ti",
      note: "Nadie más lo nota.",
      value: state.volume * 100,
      muted: state.muted,
      onValue: (next) => {
        set({ volume: next / 100, muted: false })
        applyVolume()
        renderControls()
      },
      onMute: (next) => {
        set({ muted: next })
        applyVolume()
        renderVolumePopover()
        renderControls()
      },
    }),
    line({
      label: "Para toda la sala",
      note: !canModerate()
        ? "Solo quien lleva la sala puede cambiarlo."
        : room.hb
          ? "Cambia el volumen de la película para todos. Funciona en YouTube, Twitch y Vimeo."
          : "Disponible cuando el navegador compartido esté abierto.",
      value: room.audio.volume,
      muted: room.audio.muted,
      disabled: !room.hb || !canModerate(),
      onValue: (next) => {
        driveRoomVolume(next)
        room.audio.volume = next
        room.socket?.audio({ volume: next })
      },
      onMute: (next) => {
        driveRoomMute(next)
        room.audio.muted = next
        room.socket?.audio({ muted: next })
        renderVolumePopover()
        renderControls()
      },
    }),
  )
}

function openVolume() {
  renderVolumePopover()
  volumePopover.hidden = false
  renderControls()
}

function closeVolume() {
  volumePopover.hidden = true
  renderControls()
}

function toggleVolume() {
  if (volumePopover.hidden) openVolume()
  else closeVolume()
}

function renderControls() {
  // Anything that drives the shared browser needs both a browser to drive and
  // the right to drive it. The bar itself stays put either way, so a guest can
  // still reach their own volume, theatre mode and fullscreen.
  const live = Boolean(room.hb) && canModerate()

  const ctrl = (glyph, label, onClick, options = {}) =>
    h("button.ctrl", {
      type: "button",
      "aria-label": label,
      title: options.title ?? label,
      dataset: options.dataset ?? {},
      disabled: options.needsBrowser !== false && !live,
      html: options.text
        ? `${icon(glyph, { size: 19 })}<span>${options.text}</span>`
        : icon(glyph, { size: 19 }),
      onClick,
    })

  addressInput.disabled = !live

  // With an app on the screen, the browser-only controls are dead weight —
  // CSS hides them and hands the row back to the picture. And when anything
  // is actually showing, the phone gives the screen more height.
  const media = ["youtube", "twitch"].includes(room.activity?.kind)
  els.app.dataset.media = media ? room.activity.kind : ""
  els.app.dataset.moderator = String(canModerate())
  els.controls.dataset.driver = String(live)
  els.controls.dataset.app = String(Boolean(room.activity))
  els.app.dataset.live = String(Boolean(room.hb || room.activity || room.starting))

  if (media) {
    const twitch = room.activity.kind === "twitch"
    const name = twitch ? room.activity.channel || "Elegir canal" : "YouTube"
    const open = () => twitch ? pickChannel() : openVideoSheet()
    const mod = canModerate()
    fill(els.controls,
      h("button.now-playing", { disabled: !mod, onClick: open, "aria-label":mod ? "Buscar en " + (twitch ? "Twitch" : "YouTube") : name },
        h("img.source-mark", { src: twitch ? "/twitch.svg" : "/youtube.svg", alt:"" }),
        h("span.source-name", {text: twitch && !mod && !room.activity.channel ? "Twitch" : name}),
        mod && h("span", { html: icon("search", {size:18}) })),
      !twitch && ctrl("speaker", "Volumen", toggleVolume, {needsBrowser:false}),
      ctrl("screen", "Modo cine", toggleTheatre, {needsBrowser:false, dataset:{on:String(state.theatre)}}),
      ctrl("expand", "Pantalla completa", toggleFullscreen, {needsBrowser:false}),
      mod && ctrl("x", "Cerrar la app", () => room.socket.app({action:"close"}), {needsBrowser:false}),
    )
    return
  }
  fill(
    els.controls,
    h(
      "div.controls__group",
      null,
      ctrl("backward", "Retroceder", () => tapKey("ArrowLeft"), { title: "Retroceder (←)" }),
      ctrl("play", "Reproducir o pausar", () => tapKey(serviceFor(room.currentUrl)?.id === "youtube" ? "k" : " "), {
        dataset: { primary: "true" },
        title: "Reproducir / pausar (espacio)",
      }),
      ctrl("forward", "Avanzar", () => tapKey("ArrowRight"), { title: "Avanzar (→)" }),
    ),
    canModerate()
      ? h(
          "div.address",
          null,
          historyButton("goBack", "Página anterior", "chevron-left"),
          addressInput,
          historyButton("goForward", "Página siguiente", "chevron-right"),
        )
      : h("div.address.address--readonly", null, h("span", {
          text: room.hb ? prettyHost(room.currentUrl) : "Esperando a la sala…",
        })),
    h(
      "div.controls__group",
      null,
      ctrl(
        "apps",
        "Apps de la sala",
        () =>
          canModerate()
            ? openAppsGallery()
            : toast({ title: "Apps", text: "Quien lleva la sala elige qué se abre.", glyph: "apps" }),
        {
          needsBrowser: false,
          title: "Apps — vídeo sincronizado y juegos",
          dataset: { on: String(Boolean(room.activity)) },
        },
      ),
      ctrl("reload", "Recargar", () => room.hb?.tabs.reload()),
      ctrl(
        state.muted || room.audio.muted ? "speaker-off" : "speaker",
        "Volumen",
        toggleVolume,
        {
          dataset: { on: String(!volumePopover.hidden) },
          title: "Volumen — el tuyo y el de la sala",
          needsBrowser: false,
        },
      ),
      ctrl("screen", "Modo cine", toggleTheatre, {
        dataset: { on: String(els.app.dataset.theatre === "true") },
        title: "Modo cine — oculta el chat",
        needsBrowser: false,
      }),
      ctrl("expand", "Pantalla completa", toggleFullscreen, {
        title: "Pantalla completa de la ventana",
        needsBrowser: false,
      }),
    ),
  )
}

function applyVolume() {
  if (room.hb) room.hb.volume = state.muted ? 0 : state.volume
  // The apps' players follow the same personal volume.
  setAppVolume(state.muted ? 0 : state.volume)
}

function toggleTheatre() {
  const next = els.app.dataset.theatre !== "true"
  els.app.dataset.theatre = String(next)
  set({ theatre: next })
  renderControls()
  // The stream should follow the new size, not stay letterboxed.
  setTimeout(fitToScreen, 260)
}

const floatButton = (glyph, label, onClick) => h("button", {
  type:"button", "aria-label":label, title:label, html:icon(glyph,{size:19}), onClick
})
let controlsTimer
function floatingControls(open) {
  clearTimeout(controlsTimer)
  els.app.dataset.tools = String(open)
  moreButton.setAttribute("aria-expanded", String(open))
  if (open) controlsTimer = setTimeout(() => {
    if (!els.controls.matches(":focus-within")) floatingControls(false)
  }, 5000)
}
function displayChat(visible) {
  els.app.dataset.overlayChat = String(visible)
  chatButton.setAttribute("aria-pressed",String(visible))
  if (visible) {
    room.tab = "chat"
    renderPanel()
    panelBody.scrollTop = panelBody.scrollHeight
  } else composerField.blur()
}
const chatButton = floatButton("message", "Chat flotante", () => {
  const visible = els.app.dataset.overlayChat !== "true"
  set({ overlayChat:visible })
  displayChat(visible)
})
const moreButton = floatButton("ellipsis","Controles de reproducción",() => floatingControls(els.app.dataset.tools !== "true"))
const floatMenu = h("div.float-menu", null,
  chatButton, moreButton, floatButton("gear","Preferencias del chat", () => openSettings()),
  floatButton("collapse","Salir de pantalla completa", () => toggleFullscreen()))
els.app.append(floatMenu)
els.controls.addEventListener("focusout", () => {
  if (els.app.dataset.tools === "true") floatingControls(true)
})
async function toggleFullscreen() {
  if (document.fullscreenElement) return document.exitFullscreen().catch(() => {})
  if (els.app.dataset.fullscreen === "true") return applyFullscreenState(false)
  try {
    await document.documentElement.requestFullscreen()
  } catch {
    // Browsers without the Fullscreen API can still fill the visual viewport.
    applyFullscreenState(true)
  }
}
function applyFullscreenState(active) {
  if (!active) delete els.app.dataset.solo
  els.app.dataset.fullscreen = String(active)
  floatingControls(false)
  if (active) {
    displayChat(els.app.dataset.solo !== "true" && state.overlayChat !== false)
  }
  setTimeout(fitToScreen, active ? 350 : 200)
}

/* --------------------------------------------------------------------------
   Panel: chat and people
   -------------------------------------------------------------------------- */

const composerField = h("textarea", {
  rows: "1",
  placeholder: "Escribe un mensaje",
  "aria-label": "Mensaje",
})

const composerSend = h("button.composer__send", {
  type: "button",
  disabled: true,
  "aria-label": "Enviar",
  html: icon("send", { size: 17, stroke: 1.9 }),
})

/* ---- stickers ------------------------------------------------------------ */

const stickerPicker = h("div.popover.popover--stickers", { hidden: true })

const stickerButton = h("button.composer__chip.composer__sticker", {
  type: "button",
  "aria-label": "Stickers",
  text: "🙂",
  onClick: () => toggleStickers(),
})

function renderStickerPicker() {
  fill(
    stickerPicker,
    h(
      "div.popover__head",
      null,
      h("span", { text: "Stickers" }),
      h("button.popover__close", {
        type: "button",
        "aria-label": "Cerrar",
        html: icon("x", { size: 15 }),
        onClick: closeStickers,
      }),
    ),
    room.stickers.length
      ? h(
          "div.sticker-grid",
          null,
          ...room.stickers.map((sticker) =>
            h("button", {
              type: "button",
              text: sticker.char,
              title: sticker.id,
              "aria-label": `Enviar sticker ${sticker.id}`,
              onClick: () => {
                room.socket?.sticker(sticker.id)
                closeStickers()
              },
            }),
          ),
        )
      : h("p.vol__note", { text: "Conectando con la sala…" }),
    room.commands.length
      ? h("p.vol__note", {
          text: `Escribe ${room.commands.map((c) => c.command).join(" o ")} en el chat para lanzar una animación.`,
        })
      : null,
  )
}

/* ---- GIFs ---------------------------------------------------------------- */

const gifPicker = h("div.popover.popover--gifs", { hidden: true })
const gifGrid = h("div.gif-grid")
const gifSearch = h("input.field.field--search", {
  type: "search",
  placeholder: "Buscar un GIF",
  autocomplete: "off",
})

let gifQuery = ""
let gifRequest = 0

async function loadGifs(query) {
  const ticket = ++gifRequest
  fill(gifGrid, h("div.gif-grid__note", null, h("div.spinner"), h("span", { text: "Buscando…" })))
  try {
    const { gifs } = await api.gifs(query)
    // A slower earlier search must not overwrite a newer one.
    if (ticket !== gifRequest) return
    if (!gifs.length) {
      fill(gifGrid, h("div.gif-grid__note", { text: "Nada por aquí. Prueba con otra palabra." }))
      return
    }
    fill(
      gifGrid,
      ...gifs.map((gif) =>
        h("button", {
          type: "button",
          "aria-label": gif.title,
          title: gif.title,
          // Reserve the right shape so the grid does not jump as they load.
          style: { aspectRatio: `${gif.width} / ${gif.height}` },
          onClick: () => {
            room.socket?.gif(gif)
            closeGifs()
          },
        },
        h("img", { src: gif.url, alt: "", loading: "lazy" })),
      ),
    )
  } catch (error) {
    if (ticket !== gifRequest) return
    fill(gifGrid, h("div.gif-grid__note", { text: error.message }))
  }
}

let gifDebounce = null
gifSearch.addEventListener("input", () => {
  const value = gifSearch.value.trim()
  clearTimeout(gifDebounce)
  gifDebounce = setTimeout(() => {
    gifQuery = value
    loadGifs(gifQuery)
  }, 350)
})

fill(
  gifPicker,
  h(
    "div.popover__head",
    null,
    h("span", { text: "GIFs" }),
    h("button.popover__close", {
      type: "button",
      "aria-label": "Cerrar",
      html: icon("x", { size: 15 }),
      onClick: () => closeGifs(),
    }),
  ),
  gifSearch,
  gifGrid,
  // GIPHY asks for this wherever their results are shown.
  h("p.gif-grid__credit", { text: "Powered by GIPHY" }),
)

const gifButton = h("button.composer__chip.composer__gif", {
  type: "button",
  "aria-label": "GIFs",
  text: "GIF",
  onClick: () => toggleGifs(),
})

function openGifs() {
  closeStickers()
  gifPicker.hidden = false
  gifButton.dataset.on = "true"
  loadGifs(gifQuery)
  setTimeout(() => gifSearch.focus({ preventScroll: true }), 80)
}

function closeGifs() {
  gifPicker.hidden = true
  delete gifButton.dataset.on
}

function toggleGifs() {
  if (gifPicker.hidden) openGifs()
  else closeGifs()
}

function openStickers() {
  closeGifs()
  renderStickerPicker()
  stickerPicker.hidden = false
  stickerButton.dataset.on = "true"
}

function closeStickers() {
  stickerPicker.hidden = true
  delete stickerButton.dataset.on
}

function toggleStickers() {
  if (stickerPicker.hidden) openStickers()
  else closeStickers()
}

const panelBody = h("div.panel__body")

/* ---- chat effects (!love and friends) ------------------------------------ */

const effectLayer = h("div.effects", { "aria-hidden": "true" })
let effectTimer = null

/**
 * Play an animation over the chat and take it away again.
 *
 * The animation is a third-party embed, so it goes in a sandboxed iframe: it
 * may run its own scripts, but it cannot navigate us or reach into the page.
 */
function playEffect({ url, kind = "lottie", duration = 5000, by }) {
  if (!url) return
  clearTimeout(effectTimer)

  const media =
    kind === "image"
      ? h("img.effects__image", {
          src: url,
          alt: "",
          referrerpolicy: "no-referrer",
          // A hotlink-blocked or wrong URL should vanish, not sit there broken.
          onError: (event) => event.currentTarget.remove(),
        })
      : h("iframe", {
          src: url,
          title: "Animación",
          loading: "eager",
          referrerpolicy: "no-referrer",
          sandbox: "allow-scripts allow-same-origin",
          allowtransparency: "true",
        })

  fill(
    effectLayer,
    h("div.effects__stage", null, media, by ? h("div.effects__by", { text: by }) : null),
  )
  effectLayer.dataset.on = "true"

  effectTimer = setTimeout(() => {
    effectLayer.dataset.on = "false"
    // Let the fade finish before dropping the iframe, or it blinks out.
    setTimeout(() => {
      if (effectLayer.dataset.on !== "true") fill(effectLayer)
    }, 400)
  }, duration)
}

function sendChat() {
  const text = composerField.value.trim()
  if (!text) return
  if (!room.socket?.chat(text)) {
    toast({ title: "Sin conexión", text: "Conservamos tu mensaje. Envíalo al reconectar." })
    return
  }
  composerField.value = ""
  composerField.style.height = "auto"
  composerSend.disabled = true
}

composerField.addEventListener("input", () => {
  composerSend.disabled = !composerField.value.trim()
  composerField.style.height = "auto"
  composerField.style.height = `${Math.min(110, composerField.scrollHeight)}px`
})
composerField.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault()
    sendChat()
  }
})
composerSend.addEventListener("click", sendChat)

const composer = h(
  "div.composer",
  null,
  stickerPicker,
  gifPicker,
  stickerButton,
  gifButton,
  composerField,
  composerSend,
)

let unread = 0
let shown = 100
function trimChat() {
  const kept = recent(room.messages)
  if (kept.length === room.messages.length) return
  room.messages = kept
  if (room.tab === "chat" && !els.app.hidden) renderPanelBody()
}
setInterval(trimChat, 15000)
document.addEventListener("visibilitychange", trimChat)

function showEarlier() {
  const height = panelBody.scrollHeight
  const top = panelBody.scrollTop
  shown += 100
  renderPanelBody()
  panelBody.scrollTop = top + panelBody.scrollHeight - height
}
function renderPanel() {
  if (room.tab === "chat") unread = 0
  const segmented = h(
    "div.segmented",
    null,
    ...[
      { id: "chat", label: unread ? `Chat · ${unread}` : "Chat" },
      { id: "people", label: `Gente (${room.viewers.length})` },
      { id: "apps", label: "Apps" },
      { id: "settings", label: "Ajustes" },
    ].map((item) =>
      h("button", {
        type: "button",
        html: icon(({ chat:"message", people:"users", apps:"apps", settings:"gear" })[item.id], {size:21}) + "<span>" + item.label + "</span>",
        dataset: { active: String(item.id === room.tab), tab:item.id },
        onClick: () => {
          navPulse()
          if (item.id === "settings") return openSettings()
          if (item.id === "apps") {
            if (!canModerate()) return toast({ title: "El anfitrión elige la app" })
            if (room.hb) return sheet(close => [h("h2.sheet__title",{text:"Abrir en el navegador"}), servicesGrid(close),
              h("button.btn",{text:"Cerrar",onClick:close})])
            return openAppsGallery()
          }
          room.tab = item.id
          renderPanel()
        },
      }),
    ),
  )

  // Keep the composer mounted so presence updates never dismiss the keyboard.
  if (composer.isConnected) els.panel.firstElementChild.replaceWith(segmented)
  else fill(els.panel, segmented, panelBody, effectLayer, composer)
  composer.hidden = room.tab !== "chat"
  renderPanelBody()
}

function renderPanelBody() {
  if (room.tab === "people") {
    fill(
      panelBody,
      room.modern && h("button.ready-check", {
        text: (room.viewers.find(v => v.id === room.you?.id)?.ready ? "✓ Estoy listo" : "Marcarme listo") +
          ` · ${room.viewers.filter(v => v.ready).length}/${room.viewers.length}`,
        disabled: room.status !== "connected",
        onClick: () => room.socket.ready(!room.viewers.find(v => v.id === room.you?.id)?.ready),
      }),
      ...room.viewers.map((viewer) => {
        const isYou = viewer.id === room.you?.id
        const theirRole = viewer.role ?? "guest"

        // The owner appoints moderators; moderators and the owner remove guests.
        // Nobody can act on the owner, and a moderator cannot remove a peer.
        const mayPromote = isOwner() && !isYou && theirRole !== "owner"
        const mayKick =
          canModerate() &&
          !isYou &&
          theirRole !== "owner" &&
          !(room.role === "moderator" && theirRole === "moderator")

        return h(
          "div.person",
          null,
          h("span.person__avatar", {
            text: initialsFor(viewer.name),
            style: { background: colourFor(viewer.id + viewer.name) },
          }),
          h("span.person__name", { text: (viewer.ready ? "✓ " : "") + viewer.name }),
          theirRole !== "guest"
            ? h("span.tag", {
                dataset: { tone: theirRole === "owner" ? "ok" : "accent" },
                text: theirRole === "owner" ? "ANFITRIÓN" : "MOD",
              })
            : null,
          isYou ? h("span.tag", { dataset: { tone: "accent" }, text: "TÚ" }) : null,
          mayPromote
            ? h("button.person__act", {
                type: "button",
                title: theirRole === "moderator" ? "Quitar moderador" : "Hacer moderador",
                "aria-label": theirRole === "moderator" ? "Quitar moderador" : "Hacer moderador",
                dataset: { on: String(theirRole === "moderator") },
                html: icon("shield", { size: 15 }),
                onClick: () =>
                  room.socket?.setRole(viewer.id, theirRole === "moderator" ? "guest" : "moderator"),
              })
            : null,
          mayKick
            ? h("button.person__act", {
                type: "button",
                title: "Expulsar",
                "aria-label": `Expulsar a ${viewer.name}`,
                dataset: { tone: "danger" },
                html: icon("x", { size: 15 }),
                onClick: () => confirmKick(viewer),
              })
            : null,
        )
      }),
    )
    return
  }

  const visible = state.hideEvents ? room.messages.filter(m => m.kind !== "system") : room.messages
  if (!visible.length && !room.hasEarlier) {
    fill(
      panelBody,
      h(
        "div.panel__empty",
        null,
        h("h3", { text: "Aún no hay mensajes" }),
        h("p", { text: "Comenta la película mientras la veis. Todos leen lo mismo, en directo." }),
      ),
    )
    return
  }

  const nearBottom = panelBody.scrollHeight - panelBody.scrollTop - panelBody.clientHeight < 80

  fill(
    panelBody,
    (visible.length > shown || room.hasEarlier) && h("button.resume", {
      text: "Ver mensajes anteriores · 12 h",
      onClick: () => {
        if (visible.length > shown) showEarlier()
        else room.socket.earlier(room.messages[0]?.id)
      },
    }),
    ...visible.slice(-shown).map(messageNode),
  )

  if (nearBottom) panelBody.scrollTop = panelBody.scrollHeight
}

const chatNodes = new WeakMap()
const chatTime = new Intl.DateTimeFormat("es-ES", {hour:"2-digit", minute:"2-digit"})
function messageNode(message) {
  const cached = chatNodes.get(message)
  if (cached && cached.you === room.you?.id) return cached.node
  const node = buildMessage(message)
  chatNodes.set(message, { node, you:room.you?.id })
  return node
}

let chatFrame = 0
function scheduleChat() {
  if (chatFrame) return
  chatFrame = requestAnimationFrame(() => {
    chatFrame = 0
    if (room.tab !== "chat" || els.app.hidden) return
    const messages = state.hideEvents ? room.messages.filter(m => m.kind !== "system") : room.messages
    const list = messages.slice(-shown)
    const last = panelBody.lastElementChild
    const index = list.findIndex(m => chatNodes.get(m)?.node === last)
    if (!last || index < 0 || (messages.length > shown && !panelBody.querySelector(".resume"))) {
      renderPanelBody()
      return
    }
    const nearBottom = panelBody.scrollHeight - panelBody.scrollTop - panelBody.clientHeight < 80
    const first = panelBody.querySelector(".msg")
    if (first !== chatNodes.get(list[0])?.node && !nearBottom) {
      shown += list.length - index - 1
    } else if (first) {
      let stale = first
      while (stale && stale !== chatNodes.get(list[0])?.node) {
        const next = stale.nextElementSibling
        stale.remove()
        stale = next
      }
    }
    panelBody.append(...list.slice(index+1).map(messageNode))
    if (nearBottom) panelBody.scrollTop = panelBody.scrollHeight
  })
}

function buildMessage(message) {
  if (message.kind === "system") {
    return h("div.msg.msg--system", null, h("div.msg__text", { text: message.text }))
  }
  const mine = message.viewerId && message.viewerId === room.you?.id
  return h(
    "div.msg",
    { class: mine ? "msg--mine" : "" },
    h("span.msg__avatar", {
      text: initialsFor(message.name),
      style: { background: colourFor((message.viewerId ?? "") + message.name) },
    }),
    h(
      "div.msg__body",
      null,
      h(
        "div.msg__head",
        null,
        h("span.msg__name", { text: mine ? "Tú" : message.name, style: { color: mine ? "#bc9cff" : colourFor(message.viewerId || message.name) } }),
        h("span.msg__time", {
          text: chatTime.format(message.at),
        }),
      ),
      message.kind === "sticker"
        ? h("div.msg__sticker", { text: message.char })
        : message.kind === "gif"
          ? h("img.msg__gif", {
              src: message.url,
              alt: "GIF",
              loading: "lazy",
              width: message.width,
              height: message.height,
            })
          : h("div.msg__text", { text: message.text }),
    ),
  )
}

/** A dead end: kicked, refused, or a room that no longer exists. */
function showBlocked(title, text) {
  rememberPlayback(null)
  detachStream()
  room.status = "closed"
  if (room.code) saveRecent(room.code, [])
  wake?.release().catch(() => {})
  els.sheets.replaceChildren()
  renderActivity(null)
  stopRoomsPoll()
  if (els.app.dataset.fullscreen === "true") toggleFullscreen()
  els.app.hidden = true
  fill(
    els.lobby,
    h(
      "div.lobby__card",
      null,
      h("h1.lobby__title", { text: title }),
      h("p.lobby__note", { text }),
      h("button.btn", {
        type: "button",
        text: "Volver al inicio",
        onClick: () => {
          history.replaceState(null, "", "/")
          location.reload()
        },
      }),
    ),
  )
  els.lobby.hidden = false
}

/** Removing someone is not undoable from here, so it asks first. */
function confirmKick(viewer) {
  sheet((close) => [
    h("div.sheet__title", { text: `¿Expulsar a ${viewer.name}?` }),
    h("div.sheet__text", {
      text: "Saldrá de la sala y no podrá volver a entrar con este navegador.",
    }),
    h("button.btn", {
      type: "button",
      dataset: { tone: "destructive" },
      text: "Expulsar",
      onClick: () => {
        room.socket?.kick(viewer.id)
        close()
      },
    }),
    h("button.btn", { type: "button", dataset: { tone: "quiet" }, text: "Cancelar", onClick: close }),
  ])
}

/* --------------------------------------------------------------------------
   Hyperbeam
   -------------------------------------------------------------------------- */

async function withRoomPermission(action) {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt || !room.token || room.status !== "connected") {
      showLoading("Sincronizando la sala…")
      await new Promise((resolve, reject) => {
        const done = () => { clearTimeout(timeout); resolve() }
        const timeout = setTimeout(() => {
          window.removeEventListener("room-synced", done)
          reject(Error("Sin respuesta de la sala. Comprueba tu conexión."))
        }, 9500)
        window.addEventListener("room-synced", done, {once:true})
        if (attempt === 2) room.socket.reconnect()
        else room.socket.sync()
      })
    }
    if (!canModerate() || !room.token) throw Error("Solo el anfitrión o un moderador pueden controlar el navegador.")
    try { return await action() }
    catch (err) {
      if (err.status !== 401) throw err
      if (/hyperbeam|api key/i.test(err.message) || err.details) {
        throw Error("Hyperbeam rechazó la clave del servidor. Revisa la clave y los minutos de prueba disponibles.")
      }
      if (attempt === 2) throw Error("No se pudo validar la sala. Intenta abrir el navegador otra vez.")
      await new Promise(resolve => setTimeout(resolve, 300 * (attempt + 1)))
    }
  }
}

async function start(startUrl) {
  if (room.hb) {
    if (startUrl) navigate(startUrl)
    return
  }
  if (room.starting) return
  const version = streamVersion
  room.starting = true
  renderTopbar()
  if (serviceFor(startUrl)?.id === "netflix" && els.app.dataset.solo !== "true") enterSolo()
  showSplash(serviceFor(startUrl))
  showLoading("Arrancando el navegador compartido…")

  try {
    const [{ default: Hyperbeam }, session] = await Promise.all([
      loadPlayer(),
      withRoomPermission(() => api.startSession(room.code, { startUrl, adblock:state.adblock === true, ...sessionOptions(state.playback) })),
    ])
    if (version !== streamVersion || room.status === "closed") return
    await attach(Hyperbeam, session)
    if (room.hb && startUrl && session.reused) navigate(startUrl)
  } catch (error) {
    console.error("[party] no se pudo abrir el navegador", error)
    room.starting = false
    renderTopbar()
    showError(error, startUrl)
  }
}

/** Connect to a session someone else already opened. */
async function join(session) {
  if (room.hb || room.starting) return
  room.starting = true
  renderTopbar()
  showJoining(SERVICES.find(item => item.id === session.service))
  showLoading("Conectando con la sala…")
  try {
    streamUrl = session.embedUrl
    const version = streamVersion
    const { default: Hyperbeam } = await loadPlayer()
    if (version !== streamVersion) return
    await attach(Hyperbeam, session)
  } catch (error) {
    console.error("[party] no se pudo conectar", error)
    room.starting = false
    renderTopbar()
    showError(error)
  }
}

let streamVersion = 0
let streamUrl = null
function detachStream() {
  unlistedStream = false
  hideSplash()
  leaveSolo()
  streamVersion++
  clearRecovery()
  streamUrl = null
  clearTimeout(resizeTimer)
  stopPlaybackMonitor()
  const old = room.hb
  room.hb = null
  room.starting = false
  try { old?.destroy() } catch {}
  els.mount.replaceChildren()
  els.badge.hidden = true
}

function syncScreen(session) {
  if (streamUrl && streamUrl !== session?.embedUrl) detachStream()
  if (room.starting && session && !streamUrl) streamUrl = session.embedUrl
  if (session) {
    renderActivity(null)
    join(session)
  } else renderActivityView()
}

let stallTimer = null
let reattaching = false
let reconnectAttempts = 0
function scheduleRecovery(delay) {
  if (stallTimer != null) return
  if (reconnectAttempts >= 2) {
    showStalled("No llegó el vídeo. Comprueba tu conexión.")
    return
  }
  const version = streamVersion
  stallTimer = setTimeout(() => {
    stallTimer = null
    if (version !== streamVersion || document.hidden || reattaching || room.starting) return
    reconnectAttempts++
    reattach()
  }, delay)
}
function clearRecovery() {
  clearTimeout(stallTimer)
  stallTimer = null
}

/** The badge, with a way out for someone staring at a spinner. */
function showStalled(text, keepLayout = false) {
  hideSplash()
  if (!keepLayout) leaveSolo()
  els.badge.hidden = false
  fill(
    els.badge,
    h("span.spinner", { style: { width: "13px", height: "13px" } }),
    h("span", { text }),
    h("button.badge__retry", { type: "button", text: "Reintentar", onClick: () => { reconnectAttempts = 0; reattach() } }),
  )
}

/**
 * The virtual computer is gone for good. Tell the server so it stops handing
 * out a dead `embed_url` — otherwise everyone who tries to join, or comes back
 * later, gets a session that will never connect.
 *
 * Only whoever runs the room may do this, which is also who found out.
 */
function forgetDeadSession() {
  if (!canModerate() || !room.code) return
  api.endSession(room.code).catch((err) => {
    console.warn("[party] no se pudo limpiar la sesión terminada", err)
  })
}

/**
 * Tear the stream down and build it again from the session the server still
 * has. Coming back to a backgrounded tab often leaves the WebRTC connection
 * beyond saving, and no amount of waiting brings it round.
 */
async function reattach() {
  if (reattaching || room.starting || room.status === "closed") return
  reattaching = true
  clearRecovery()
  showStalled("Reconectando…")

  try {
    const version = streamVersion
    const session = await api.getSession(room.code) ||
      (unlistedStream && streamUrl ? {embedUrl:streamUrl} : null)
    if (version !== streamVersion || (room.hb && streamPlaying)) return
    const recoveringLocal = unlistedStream && session?.embedUrl === streamUrl
    detachStream()
    unlistedStream = recoveringLocal
    if (!session) {
      renderTopbar()
      renderControls()
      renderActivityView()
      return
    }
    const { default: Hyperbeam } = await loadPlayer()
    if (version + 1 !== streamVersion || room.starting) return
    showJoining(serviceFor(room.currentUrl))
    await attach(Hyperbeam, session)
  } catch (error) {
    room.starting = false
    console.error("[party] no se pudo recuperar el vídeo", error)
    showStalled("Sin conexión")
  } finally {
    reattaching = false
  }
}

async function attach(Hyperbeam, session) {
  showLoading("Conectando con el vídeo…")

  streamPlaying = false
  room.connection = "connecting"
  if (!reattaching) reconnectAttempts = 0
  const version = ++streamVersion
  streamUrl = session.embedUrl
  room.starting = true
  const hb = await Hyperbeam(els.mount, session.embedUrl, {
    playoutDelay: state.playback !== "instant",
    disableInput: !canModerate(),
    volume: state.muted ? 0 : state.volume,
    // We forward keys ourselves so typing in the chat never leaks into the film.
    delegateKeyboard: true,
    onDisconnect: (event) => {
      if (version !== streamVersion) return
      stopPlaybackMonitor()
      streamVersion++
      streamPlaying = false
      room.starting = false
      clearRecovery()
      room.hb = null
      renderTopbar()
      renderControls()

      // "inactive" y "absolute" son la máquina virtual apagándose de verdad, no
      // un corte de red. El servidor todavía guarda la sesión muerta, y si no
      // se la quitamos, el siguiente intento se conecta a una URL que ya no
      // lleva a ninguna parte y la sala se queda dando vueltas.
      if (event?.type === "inactive" || event?.type === "absolute") {
        if (!unlistedStream) forgetDeadSession()
        unlistedStream = false
        streamUrl = null
        showIdle(
          event.type === "absolute"
            ? "La sesión llegó a su duración máxima. Vuelve a abrirla para seguir."
            : "El navegador compartido se cerró por inactividad.",
        )
        return
      }
      showStalled("Recuperando el video…")
      scheduleRecovery(1800)
    },
    onConnectionStateChange: ({ state: connection }) => {
      if (version !== streamVersion) return
      clearTimeout(reconnectNotice)
      streamPlaying = connection === "playing"
      checkStream()
      room.connection = connection
      if (connection === "playing") {
        reconnectAttempts = 0
        clearRecovery()
        els.badge.hidden = true
        return
      }
      if (connection === "reconnecting") {
        if (pendingService && reconnectAttempts < 2) return scheduleRecovery(15000)
        // A short network handover can recover without covering the picture
        // or dropping out of the fullscreen tablet layout.
        reconnectNotice = setTimeout(() => {
          if (version === streamVersion && room.connection === "reconnecting") {
            showStalled("Reconectando…", true)
          }
        }, 1800)
        // If it is still stuck after this, the stream is not coming back on its
        // own and a fresh attach is the only thing that will fix it.
        scheduleRecovery(15000)
        return
      }
      if (connection === "failed") {
        showStalled("Se perdió la conexión")
        clearRecovery()
        scheduleRecovery(3000)
      }
    },
    onCloseWarning: (event) => {
      // Con el reloj de inactividad desactivado en el servidor esto ya no
      // debería saltar a media película. Si salta, el aviso dice cuánto queda
      // y qué hacer, en vez de limitarse a asustar.
      const seconds = Math.round((event?.deadline?.delay ?? 0) / 1000)
      const left = seconds > 90 ? `${Math.round(seconds / 60)} min` : `${seconds || "unos"} s`
      toast({
        title: "El navegador compartido se va a cerrar",
        text:
          event?.type === "absolute"
            ? `Llega a su duración máxima en ${left}. Ábrelo otra vez para seguir viendo.`
            : `Se cerrará en ${left} si nadie lo toca. Mueve el ratón sobre el vídeo para mantenerlo.`,
        glyph: "timer",
        color: "var(--orange)",
        duration: 8000,
      })
    },
  })

  if (version !== streamVersion) {
    hb.destroy()
    return
  }
  room.hb = hb
  room.adblockActive = session.adblock === true
  resizeStream = createResizer()
  startPlaybackMonitor(hb)
  // A guest watches: their clicks and keys never reach the shared browser.
  room.hb.disableInput = !canModerate()
  if (streamPlaying) {
    clearRecovery()
    els.badge.hidden = true
  } else scheduleRecovery(20000)

  room.starting = false
  els.overlay.hidden = true
  renderTopbar()
  renderControls()
  applyVolume()
  // The room's volume controls only work with a browser attached.
  if (!volumePopover.hidden) renderVolumePopover()
  watchTabs()
  fitToScreen()
}

function watchTabs() {
  const hb = room.hb
  const inspectPopup = watchPopups(hb, () => room.hb === hb && isOwner() && state.adblock === true,
    () => { if (isOwner() && state.adblock) toast({title:"No se pudo filtrar una pestaña emergente"}) })
  const recover = url => restoreMovie(hb.tabs, url, () => room.hb === hb && isOwner()).catch(() => {})
  hb.tabs.onUpdated.addListener((_id, changeInfo, tab) => {
    if (inspectPopup(_id, changeInfo.url || tab?.url)) return
    if (room.hb !== hb || tab?.active === false) return
    const url = changeInfo.url || tab?.url
    recover(url)
    observeTab(url || room.currentUrl, changeInfo.status || tab?.status)
    if (!url) return
    room.currentUrl = url
    if (document.activeElement !== addressInput) addressInput.value = prettyHost(url)
  })
  const refresh = () => hb.tabs
    .query({ active: true })
    .then((tabs) => {
      const tab = tabs?.[0]
      if (room.hb !== hb || !tab?.url) return
      recover(tab.url)
      observeTab(tab.url, tab.status)
      room.currentUrl = tab.url
      addressInput.value = prettyHost(tab.url)
    })
    .catch(() => {})
  refresh()
  Promise.resolve(hb.tabs.onActivated?.addListener(refresh)).catch(() => {})
}

let resizeTimer, resizeStream, playbackMonitor, qualityTimer, reconnectNotice
function stopPlaybackMonitor() {
  clearTimeout(reconnectNotice)
  clearInterval(qualityTimer)
  playbackMonitor = null
}

function startPlaybackMonitor(hb) {
  clearInterval(qualityTimer)
  playbackMonitor = createPlaybackMonitor(state.playback, navigator.connection)
  if (state.playback === "instant" || state.playback === "save") return
  qualityTimer = setInterval(() => {
    if (room.hb !== hb) return
    if (!isOwner() || !streamPlaying || document.hidden) {
      playbackMonitor.resetSamples()
      return
    }
    const video = els.mount.shadowRoot?.querySelector("video") || els.mount.querySelector("video")
    const quality = video?.getVideoPlaybackQuality?.()
    if (playbackMonitor.sample(navigator.connection, quality)) fitToScreen()
  }, 3000)
}

function fitToScreen() {
  clearTimeout(resizeTimer)
  resizeTimer = setTimeout(async () => {
    const hb = room.hb
    if (!hb || !isOwner() || document.hidden || els.app.dataset.keyboard === "true") return
    const {width, height} = els.screen.getBoundingClientRect()
    const economy = playbackMonitor?.reduced ?? sessionOptions(state.playback).economy
    const size = els.app.dataset.solo === "true"
      ? tabletSize(width, height, hb.maxArea, economy)
      : streamSize(width, height, devicePixelRatio, hb.maxArea, economy)
    if (!size) return
    try { await resizeStream(hb, size) }
    catch (error) { console.warn("[party] resize rechazado", error) }
  }, 210)
}

function updatePlaybackMode() {
  const hb = room.hb
  if (!hb) return
  const buffered = state.playback !== "instant"
  if (hb.playoutDelay !== buffered) hb.playoutDelay = buffered
  startPlaybackMonitor(hb)
  fitToScreen()
}
if (window.ResizeObserver) new ResizeObserver(fitToScreen).observe(els.screen)

function navigate(input) {
  const url = toUrl(input)
  if (!url) return
  if (!room.hb) return start(url)
  els.overlay.hidden = true
  const hb = room.hb
  showSplash(serviceFor(url))
  hb.tabs.update({ url }).then(tab => {
    if (room.hb === hb && tab?.url) observeTab(tab.url, tab.status)
  }).catch((error) => {
    if (room.hb !== hb) return
    hideSplash()
    leaveSolo()
    toast({ title: "No se pudo abrir", text: String(error.message ?? error), color: "var(--red)" })
  })
  addressInput.blur()
}

addressInput.addEventListener("focus", () => {
  addressInput.value = room.currentUrl
  requestAnimationFrame(() => addressInput.select())
})
addressInput.addEventListener("blur", () => {
  addressInput.value = prettyHost(room.currentUrl)
})
addressInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") navigate(addressInput.value)
  if (event.key === "Escape") addressInput.blur()
})

/* --------------------------------------------------------------------------
   Settings
   -------------------------------------------------------------------------- */

async function openSettings() {
  const close = sheet(() => [
    h("div.sheet__title", { text: "Ajustes de la sala" }),
    h("div.spinner"),
  ])
  const config = room.config
  const session = room.hb || streamUrl

  close()
  if (room.status === "closed") return
  sheet((dismiss) => {
    const nameField = h("input.field", {
      value: room.you?.name ?? state.name,
      maxlength: "24",
      "aria-label": "Tu nombre",
    })

    // A user agent is only meaningful once you can see which one went out, so
    // it is shown here rather than left to the server logs.
    const agent = config?.activeUserAgent ?? config?.userAgent
    const fellBack =
      config?.activeUserAgent && config?.userAgent && config.activeUserAgent !== config.userAgent
    const rows = [
      ["Navegador compartido", session ? "En marcha" : "Detenido"],
      ["Clave de API", config?.configured ? (config.testKey ? "De prueba" : "Activa") : "Sin configurar"],
      ["Resolución", room.hb?.width ? `${room.hb.width}×${room.hb.height}` : "Automática"],
      [
        "User agent",
        agent
          ? fellBack
            ? `${agent} (el tuyo fue rechazado)`
            : agent
          : "Por defecto (Chrome de escritorio)",
      ],
      ["Personas en la sala", String(room.viewers.length)],
      ["Tu papel", ROLE_LABEL[room.role]],
      ["Código", room.code ?? "—"],
    ]

    const adInfo = h("div.sheet__text",{"aria-live":"polite"})
    function explainAdblock() {
      const active = session && room.adblockActive
      adInfo.textContent = active
        ? (state.adblock ? "Bloqueador activo en el navegador compartido." : "El bloqueo de Hyperbeam se desactivará al abrir otro navegador.")
        : !state.adblock ? "Opcional para los sitios del navegador compartido."
        : !config?.supportsAdblock ? "Filtro de pestañas publicitarias conocidas. El bloqueo dentro de las páginas está pendiente de activar en el servidor."
        : session ? "Filtro de pestañas activo. El bloqueo dentro de las páginas se solicita al iniciar un navegador nuevo."
        : "Se solicitará al abrir el navegador compartido."
      adInfo.textContent += " No afecta a los reproductores directos de YouTube y Twitch."
    }
    explainAdblock()
    return [
      h("div.sheet__title", { text: "Ajustes de la sala" }),
      isOwner() && h("label.sheet__toggle",null,"Bloquear anuncios",
        h("input",{type:"checkbox",checked:state.adblock === true,onChange:e=>{
          set({adblock:e.target.checked})
          explainAdblock()
        }})),
      isOwner() && adInfo,
      h("label.sheet__toggle.playback-choice", null, "Reproducción",
        h("select", { "aria-label":"Reproducción", onChange:e => {
          set({ playback:e.target.value })
          updatePlaybackMode()
        } }, ...[["auto","Automática"],["smooth","Video fluido"],["instant","Baja latencia"],["save","Ahorrar datos"]].map(([value,text]) =>
          h("option",{value,text,selected:(state.playback || "auto") === value})))),
      h("div.sheet__text", { text: "Automática ajusta la resolución según la red. Video fluido la baja antes si se pierden cuadros. Baja latencia prioriza los controles." }),
      h("div.sheet__text", { text: room.modern ? "Historial de la sala · 12 horas" : "Historial en este dispositivo · hasta 12 horas" }),
      h("label.sheet__toggle.opacity-range", null, "Fondo del chat flotante",
        h("input", { type:"range", min:"10", max:"95", value:Math.round(100*(state.chatOpacity ?? 0.54)),
          onInput:e => {
            set({ chatOpacity:Number(e.target.value)/100 })
            els.app.style.setProperty("--chat-alpha",String(state.chatOpacity))
          } })),
      typeof navigator.vibrate === "function" && h("label.sheet__toggle", null, "Vibrar al tocar la barra inferior",
        h("input", { type:"checkbox", checked:state.navVibration !== false, onChange:e => {
          set({ navVibration:e.target.checked })
          navPulse()
        } })),
      h("label.sheet__toggle", null, "Mostrar avisos de la sala",
        h("input", { type: "checkbox", checked: !state.hideEvents, onChange: e => {
          set({ hideEvents: !e.target.checked })
          renderPanelBody()
        } })),
      h("label.sheet__toggle", null, "Texto grande en el chat",
        h("input", { type: "checkbox", checked: state.largeText, onChange: e => {
          set({ largeText: e.target.checked })
          els.panel.dataset.large = String(state.largeText)
        } })),
      navigator.wakeLock && h("label.sheet__toggle", null, "Mantener la pantalla encendida",
        h("input", { type: "checkbox", checked: state.keepAwake, onChange: e => {
          set({ keepAwake: e.target.checked })
          refreshWakeLock()
        } })),
      h("button.btn", { dataset: { tone: "quiet" }, text: "Sincronizar ahora", onClick: () => {
        room.socket.sync()
        dismiss()
      } }),
      h("div.sheet__text", { text: "Tu nombre en el chat" }),
      nameField,
      h("button.btn", {
        type: "button",
        dataset: { tone: "quiet" },
        text: "Guardar nombre",
        onClick: () => {
          const next = nameField.value.trim()
          if (!next) return
          set({ name: next })
          room.socket?.rename(next)
          dismiss()
          toast({ title: "Nombre actualizado", text: next, glyph: "users" })
        },
      }),
      h(
        "details.sheet__rows",
        null,
        h("summary", { text:"Información técnica" }),
        ...rows.map(([label, value]) =>
          h("div.sheet__row", null, h("span", { text: label }), h("span", { text: value })),
        ),
      ),
      isOwner()
        ? h(
            "label.sheet__toggle",
            null,
            h(
              "span",
              null,
              h("span", { text: "Sala cerrada", style: { display: "block", fontWeight: "600" } }),
              h("span", {
                text: "Nadie nuevo puede entrar. Los que ya están se quedan.",
                style: { display: "block", fontSize: "12.5px", color: "var(--label-2)" },
              }),
            ),
            (() => {
              const box = h("input", { type: "checkbox", checked: room.locked })
              box.addEventListener("change", () => room.socket?.lock(box.checked))
              return box
            })(),
          )
        : null,
      config?.testKey
        ? h("div.sheet__text", {
            text: "La clave de prueba tiene minutos limitados: cierra el navegador al terminar.",
          })
        : null,
      session && canModerate()
        ? h("button.btn", {
            type: "button",
            dataset: { tone: "destructive" },
            text: "Cerrar el navegador compartido",
            onClick: async () => {
              dismiss()
              try {
                await withRoomPermission(() => api.endSession(room.code))
                detachStream()
              } catch (err) {
                if (room.hb) els.overlay.hidden = true
                toast({ title:"No se pudo cerrar", text:err.message })
                return
              }
              renderTopbar()
              renderControls()
              showIdle()
            },
          })
        : null,
      h("button.btn", { text: "Salir de la sala", dataset: { tone: "quiet" }, onClick: () => {
        leavePlayback()
      } }),
      h("button.btn", { type: "button", dataset: { tone: "quiet" }, text: "Cerrar", onClick: dismiss }),
    ]
  })
}

function askName() {
  return new Promise((resolve) => {
    sheet(
      (close) => {
        const field = h("input.field", {
          placeholder: "Tu nombre",
          maxlength: "24",
          value: state.name,
        })
        const confirm = () => {
          const name = field.value.trim() || "Invitado"
          set({ name })
          close()
          resolve(name)
        }
        field.addEventListener("keydown", (event) => {
          if (event.key === "Enter") confirm()
        })
        setTimeout(() => field.focus(), 80)
        return [
          h("div.sheet__title", { text: "¿Cómo te llamas?" }),
          h("div.sheet__text", {
            text: "Así te verá el resto de la sala en el chat y en la lista de gente.",
          }),
          field,
          h("button.btn", { type: "button", text: "Entrar en la sala", onClick: confirm }),
        ]
      },
      { dismissable: false },
    )
  })
}

/* --------------------------------------------------------------------------
   Keyboard: forward to the film unless the user is typing to people
   -------------------------------------------------------------------------- */

const isTyping = () => {
  const el = document.activeElement
  return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)
}

for (const type of ["keydown", "keyup"]) {
  window.addEventListener(
    type,
    (event) => {
      if (!room.hb || !canModerate() || els.sheets.childElementCount || isTyping() || event.metaKey || event.ctrlKey || event.altKey) return
      // The film gets the key; the page should not also scroll.
      if ([" ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault()
      }
      room.hb.sendEvent({ type, key: event.key })
    },
    { capture: true },
  )
}

let wake = null
async function refreshWakeLock() {
  if (!state.keepAwake) return wake?.release().catch(() => {})
  if (document.hidden || !navigator.wakeLock || room.status !== "connected" || (wake && !wake.released)) return
  try {
    wake = await navigator.wakeLock.request("screen")
    if (!state.keepAwake || room.status === "closed") await wake.release()
  } catch { toast({ title: "El dispositivo no permite mantener la pantalla activa" }) }
}

document.addEventListener("visibilitychange", () => {
  refreshWakeLock()
  playbackMonitor?.resetSamples()
  if (document.visibilityState !== "visible" || !room.hb) return
  // A backgrounded tab has its media suspended; nudge it, and if the nudge does
  // not take, rebuild the stream rather than leave a spinner up forever.
  if (room.connection !== "playing") {
    try {
      room.hb.reconnect()
    } catch {
      /* the SDK is past nudging */
    }
    clearRecovery()
    scheduleRecovery(10000)
  }
  fitToScreen()
})

window.addEventListener("resize", () => fitToScreen())
document.addEventListener("fullscreenchange", () => applyFullscreenState(document.fullscreenElement === document.documentElement))

/* --------------------------------------------------------------------------
   The on-screen keyboard
   -------------------------------------------------------------------------- */

/**
 * A phone keyboard covers the bottom of the window without the page ever
 * hearing about it: `100dvh` still measures the whole screen, so the composer
 * ends up underneath the keys. The visual viewport does know, so the layout is
 * sized from that instead, and the message field is kept in view.
 */
function trackKeyboard() {
  const vv = window.visualViewport
  if (!vv) return

  const apply = () => {
    // How much of the window the keyboard is covering.
    const hidden = Math.max(0, window.innerHeight - vv.height - vv.offsetTop)
    document.documentElement.style.setProperty("--keyboard", `${Math.round(hidden)}px`)
    els.app.dataset.keyboard = hidden > 80 ? "true" : "false"
    if (hidden > 80 && document.activeElement === composerField) {
      composerField.scrollIntoView({ block: "nearest" })
    }
  }

  vv.addEventListener("resize", apply)
  vv.addEventListener("scroll", apply)
  apply()
}

composerField.addEventListener("focus", () => {
  // Give the keyboard a moment to finish animating before chasing the field.
  setTimeout(() => composerField.scrollIntoView({ block: "nearest" }), 320)
})

/* --------------------------------------------------------------------------
   Popovers close when you look away from them
   -------------------------------------------------------------------------- */

document.addEventListener("pointerdown", (event) => {
  if (!volumePopover.hidden && !volumePopover.contains(event.target)) {
    // The button that opened it does its own toggling.
    if (!event.target.closest?.('.ctrl[aria-label="Volumen"]')) closeVolume()
  }
  if (!stickerPicker.hidden && !stickerPicker.contains(event.target)) {
    if (!event.target.closest?.(".composer__sticker")) closeStickers()
  }
  if (!gifPicker.hidden && !gifPicker.contains(event.target)) {
    if (!event.target.closest?.(".composer__gif")) closeGifs()
  }
})

window.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return
  if (!document.fullscreenElement && els.app.dataset.fullscreen === "true") applyFullscreenState(false)
  if (!volumePopover.hidden) closeVolume()
  if (!stickerPicker.hidden) closeStickers()
  if (!gifPicker.hidden) closeGifs()
})

/* --------------------------------------------------------------------------
   Boot
   -------------------------------------------------------------------------- */

/* --------------------------------------------------------------------------
   Everything the room tells us
   -------------------------------------------------------------------------- */

// A room can be recreated while its player is still running. Never store an
// embed URL, login, token or navigation history in a playback checkpoint.
const resumeKey = code => "zyrax:playback:" + code
let localCheckpoint = null
let fallbackRestore = null
let unlistedStream = false

function rememberPlayback(media) {
  if (!room.code) return
  const now = Date.now()
  const code = room.code
  localCheckpoint = null
  if (media?.kind === "youtube" && /^[\w-]{11}$/.test(media.videoId || "")) {
    localCheckpoint = {code,at:now,kind:"youtube",videoId:media.videoId,
      playing:!!media.playing,position:Math.max(0,Number(media.position)||0)}
  } else if (media?.kind === "twitch" && /^[a-z0-9_]{3,25}$/i.test(media.channel || "")) {
    localCheckpoint = {code,at:now,kind:"twitch",channel:media.channel}
  }
  try {
    if (localCheckpoint) sessionStorage.setItem(resumeKey(code),JSON.stringify(localCheckpoint))
    else sessionStorage.removeItem(resumeKey(code))
  } catch {}
}

function checkpointPlayer() {
  if (room.status === "closed" || !localCheckpoint) return
  const video = currentVideo()
  if (video?.videoId === localCheckpoint.videoId && video) rememberPlayback(video)
  else if (room.activity?.kind === "twitch") rememberPlayback(room.activity)
}
window.addEventListener("pagehide", checkpointPlayer)
document.addEventListener("visibilitychange", () => { if (document.hidden) checkpointPlayer() })
setInterval(checkpointPlayer, 5000)

function recoverPlayback(event) {
  if (!event.revived || !isOwner() || event.activity || event.session || streamUrl || room.starting) return null
  let saved = localCheckpoint
  try { saved ??= JSON.parse(sessionStorage.getItem(resumeKey(room.code))) } catch {}
  if (!saved || saved.code !== room.code || Date.now() - saved.at > 30*60*1000) return null
  const media = currentVideo() || saved
  if (media.kind === "twitch" && /^[a-z0-9_]{3,25}$/i.test(media.channel || "")) {
    room.socket.app({action:"open",app:"twitch",channel:media.channel,recover:true})
    return media
  }
  if (media.kind !== "youtube" || !/^[\w-]{11}$/.test(media.videoId || "")) return null
  const position = Math.min(86400,Math.max(0,Number(media.position)||0))
  const playing = !!media.playing
  room.socket.app({action:"open",app:"youtube",video:media.videoId,recover:true,position,playing})
  if (!event.playbackRecovery) {
    // Older hubs acknowledge open, then pause and seek separately. Do not
    // rewind the live iframe to zero while those acknowledgements arrive.
    fallbackRestore = {id:media.videoId, skip:playing ? 1 : 2, until:Date.now()+3000}
    if (!playing) room.socket.app({action:"pause"})
    room.socket.app({action:"seek",position})
  }
  return {...media,position,playing}
}

function canReleaseLegacy() {
  return !room.config?.instantLeave && isOwner() && room.viewers.length === 1 &&
    room.status === "connected" && Boolean(streamUrl)
}

async function releaseAndLeave(event) {
  if (!canReleaseLegacy()) return leavePlayback()
  event.currentTarget.disabled = true
  try {
    await api.endSession(room.code)
    leavePlayback()
  } catch (err) {
    toast({title:"No se pudo cerrar el navegador",text:err.message})
  }
}

function leavePlayback() {
  room.status = "closed"
  rememberPlayback(null)
  room.socket.leave()
  location.replace("/")
}

function handleRoomEvent(event) {
  switch (event.type) {
    case "status":
      room.status = event.status
      room.token = null
      setRoomToken(null)
      if (!room.hb && !room.starting && !room.activity && !streamUrl) showIdle()
      renderTopbar()
      if (room.tab === "people") renderPanelBody()
      break

    case "replaced":
      showBlocked("Sala abierta en otra pestaña", "Puedes continuar allí.")
      break

    case "welcome":
      if (room.tab !== "chat" && room.messages.length) {
        const last = room.messages.at(-1).id
        const index = event.history?.findIndex(m => m.id === last) ?? -1
        if (index >= 0) unread += event.history.slice(index + 1).filter(m => m.kind !== "system").length
      }
      room.status = "connected"
      if (state.lastRoom !== event.code) set({ lastRoom: event.code })
      refreshWakeLock()
      room.you = event.you
      room.viewers = event.viewers
      setClock(event.serverTime)
      room.modern = event.protocol >= 2
      const incoming = recent(event.history ?? [])
      if (room.modern) {
        const overlap = incoming.length && room.messages.some(m => m.id === incoming[0].id && m.at === incoming[0].at)
        if (!overlap || !event.hasEarlier) {
          room.messages = incoming
          room.hasEarlier = event.hasEarlier
        } else room.messages = mergeHistory(room.messages, incoming)
        saveRecent(room.code, [])
      } else {
        const cached = event.revived ? [] : readRecent(room.code)
        room.messages = mergeHistory(cached, incoming)
        saveRecent(room.code, room.messages)
      }
      room.stickers = event.stickers ?? []
      room.commands = event.commands ?? []
      room.code = event.code ?? room.code
      room.locked = Boolean(event.locked)
      room.ownerId = event.ownerId ?? null
      room.role = event.role ?? "guest"
      room.token = event.token
      setRoomToken(event.token)
      window.dispatchEvent(new Event("room-synced"))
      if (event.audio) room.audio = event.audio
      fallbackRestore = null
      const restored = recoverPlayback(event)
      const keepStream = (event.revived || unlistedStream) && streamUrl && !event.session && !event.activity
      unlistedStream = Boolean(keepStream)
      room.activity = event.activity ?? restored
      rememberPlayback(room.activity)
      if (event.revived && !restored && !keepStream) {
        toast({title:"Sala recuperada",glyph:"reload",duration:2200})
      }
      renderTopbar()
      renderControls()
      renderPanel()
      // Someone opened the browser — or an app — before we arrived: join it.
      if (room.hb) { room.hb.disableInput = !canModerate(); fitToScreen() }
      if (!keepStream) syncScreen(event.session)
      break

    case "role":
      // Being crowned deserves more than a relabel.
      if (event.role === "moderator" && room.role !== "moderator") {
        toast({
          title: "👑 Eres la reina de la sala",
          text: "Puedes poner la película, controlarla y cuidar de la sala.",
          glyph: "heart",
          color: "var(--accent)",
          duration: 5000,
        })
      }
      // The token is what the HTTP routes ask for; the role is what it buys.
      setRoomToken(event.token)
      room.token = event.token
      room.role = event.role
      room.ownerId = event.ownerId ?? room.ownerId
      if (room.hb) { room.hb.disableInput = !canModerate(); fitToScreen() }
      renderTopbar()
      renderControls()
      renderPanel()
      if (!room.hb && !room.starting && !room.activity && !streamUrl) showIdle()
      break

    case "presence":
      room.viewers = event.viewers
      room.ownerId = event.ownerId ?? null
      room.locked = Boolean(event.locked)
      room.role = room.viewers.find((viewer) => viewer.id === room.you?.id)?.role ?? room.role
      if (room.hb) { room.hb.disableInput = !canModerate(); fitToScreen() }
      renderTopbar()
      renderControls()
      renderPanel()
      if (!room.hb && !room.starting && !room.activity && !streamUrl) showIdle()
      break

    case "you":
      room.you = event.you
      renderPanel()
      break

    case "earlier":
      if (room.messages[0]?.id !== event.before) break
      room.messages = mergeHistory(event.history, room.messages)
      room.hasEarlier = event.hasEarlier
      if (room.tab === "chat") showEarlier()
      break

    case "chat":
      room.messages.push(event.message)
      if (!room.modern) saveRecent(room.code, recent(room.messages))
      if (room.tab === "chat") scheduleChat()
      else if (event.message.kind !== "system") {
        unread++
        els.panel.querySelector(".segmented button span").textContent = `Chat · ${unread}`
      }
      break

    case "effect":
      playEffect(event)
      break

    case "activity":
      if (fallbackRestore && Date.now() < fallbackRestore.until &&
          event.activity?.videoId === fallbackRestore.id && fallbackRestore.skip-- > 0) break
      fallbackRestore = null
      if (event.activity && unlistedStream) detachStream()
      rememberPlayback(event.activity)
      if (!event.activity && !room.starting && els.app.dataset.fullscreen === "true") toggleFullscreen()
      room.activity = event.activity
      renderActivityView()
      break

    case "cue":
      showCue(event)
      break

    case "app-denied":
      cancelIntro()
      toast({ title: "La sala dice que no", text: event.reason, glyph: "info" })
      break

    case "audio":
      // Someone else moved the room's volume; follow along without touching the
      // player, or every client would send its own keys and it would move once
      // per person.
      room.audio = event.audio
      if (!volumePopover.hidden) renderVolumePopover()
      renderControls()
      break

    case "session":
      if (event.session) rememberPlayback(null)
      unlistedStream = false
      syncScreen(event.session)
      break

    case "kicked":
      room.socket?.close()
      showBlocked("Te han expulsado", event.reason ?? "Ya no estás en esta sala.")
      break

    case "denied":
      room.socket?.close()
      showBlocked("No puedes entrar", event.reason ?? "La sala no te deja pasar.")
      break

    case "no-room":
      // With revival in place this only happens for malformed codes or a
      // server with every slot occupied.
      room.socket?.close()
      showLobby({ notice: `No se pudo abrir la sala ${event.code}. Prueba en un momento.` })
      break
  }
}

/* --------------------------------------------------------------------------
   The landing page: no room yet
   -------------------------------------------------------------------------- */

/** Ticking while the landing page is up, so the room list stays true. */
let roomsPoll = null

function stopRoomsPoll() {
  clearInterval(roomsPoll)
  roomsPoll = null
}

/**
 * The list of rooms anyone may walk into. The server decides what belongs here
 * — a locked room is nobody's business — so this only draws what it is given.
 */
function renderOpenRooms(container, rooms, onPick) {
  if (rooms === null) {
    fill(container, h("p.rooms__empty", { text: "No se pudo cargar la lista de salas." }))
    return
  }
  if (!rooms.length) {
    fill(
      container,
      h("p.rooms__empty", {
        text: "Ahora mismo no hay ninguna sala abierta. Crea la primera.",
      }),
    )
    return
  }

  fill(
    container,
    ...rooms.map((entry) =>
      h(
        "button.room-card",
        { type: "button", onClick: () => onPick(entry.code) },
        h(
          "div.room-card__main",
          null,
          h("div.room-card__code", { text: entry.code }),
          h("div.room-card__host", {
            // `text`, never `html`: this name was typed by a stranger.
            text: entry.host ? `de ${entry.host}` : "sin anfitrión ahora mismo",
          }),
        ),
        h(
          "div.room-card__meta",
          null,
          entry.live
            ? h("span.tag", { dataset: { tone: "ok" }, text: "EN MARCHA" })
            : h("span.tag", { text: "ESPERANDO" }),
          h("span.room-card__people", {
            text: `${entry.viewers} ${entry.viewers === 1 ? "persona" : "personas"}`,
          }),
        ),
        h("span.room-card__go", { html: icon("chevron-right", { size: 15 }) }),
      ),
    ),
  )
}

/** Everything before a room exists: open one, pick one, or type a code. */
function showLobby({ notice, code = "" } = {}) {
  els.app.hidden = true
  els.lobby.hidden = false

  const nameField = h("input.field", {
    type: "text",
    placeholder: "Tu nombre",
    maxlength: "24",
    value: state.name,
    autocomplete: "nickname",
  })

  const codeField = h("input.field.field--code", {
    type: "text",
    placeholder: "CÓDIGO",
    "aria-label": "Código o enlace de sala",
    onPaste: event => {
      const value = event.clipboardData.getData("text").trim()
      try {
        const url = new URL(value)
        if (url.origin !== location.origin || !/^\/[A-Za-z0-9]{6}\/?$/.test(url.pathname)) return
        event.preventDefault()
        codeField.value = normalizeCode(url.pathname)
      } catch {}
    },
    value: code,
    autocapitalize: "characters",
    autocomplete: "off",
    spellcheck: "false",
    inputmode: "text",
    onInput: (event) => {
      event.target.value = normalizeCode(event.target.value)
    },
  })

  const message = h("p.lobby__error", { hidden: true })
  const say = (text) => {
    message.textContent = text
    message.hidden = !text
  }
  if (notice) say(notice)

  const rememberName = () => {
    const name = nameField.value.trim() || "Invitado"
    set({ name })
    return name
  }

  const createButton = h("button.btn", {
    type: "button",
    text: "Crear una sala",
    onClick: async () => {
      createButton.disabled = true
      createButton.textContent = "Creando…"
      try {
        const { code: fresh } = await api.createRoom()
        rememberName()
        enterRoom(fresh)
      } catch (error) {
        say(error.message)
        createButton.disabled = false
        createButton.textContent = "Crear una sala"
      }
    },
  })

  const joinButton = h("button.btn", {
    type: "button",
    dataset: { tone: "quiet" },
    text: "Entrar",
    onClick: async () => {
      const wanted = normalizeCode(codeField.value)
      if (wanted.length < 6) return say("El código tiene 6 caracteres.")
      joinButton.disabled = true
      try {
        const found = await api.findRoom(wanted)
        if (!found) {
          // Could be a typo — or a room the server forgot. First press warns;
          // pressing again walks in and revives the room with that code.
          if (codeField.dataset.confirmed === wanted) {
            rememberName()
            enterRoom(wanted)
            return
          }
          codeField.dataset.confirmed = wanted
          say("Esa sala no existe ahora mismo. Revisa el código — o pulsa Entrar otra vez para abrirla igualmente.")
          return
        }
        if (found.locked) say("La sala está cerrada, puede que no te deje entrar.")
        rememberName()
        enterRoom(wanted)
      } catch (error) {
        say(error.message)
      } finally {
        joinButton.disabled = false
      }
    },
  })

  codeField.addEventListener("keydown", (event) => {
    if (event.key === "Enter") joinButton.click()
  })

  /** Walking into a room found on the list is the same as typing its code. */
  const pickRoom = (wanted) => {
    rememberName()
    enterRoom(wanted)
  }

  const roomsList = h("div.rooms__list")
  const roomsCount = h("span.rooms__count", { text: "" })

  async function loadRooms() {
    try {
      const { rooms } = await api.listRooms()
      renderOpenRooms(roomsList, rooms, pickRoom)
      roomsCount.textContent = rooms.length
        ? `${rooms.length} ${rooms.length === 1 ? "sala" : "salas"}`
        : ""
    } catch (error) {
      console.warn("[party] no se pudo listar las salas", error)
      renderOpenRooms(roomsList, null, pickRoom)
      roomsCount.textContent = ""
    }
  }

  fill(
    els.lobby,
    h(
      "div.landing",
      null,
      h(
        "header.landing__hero",
        null,
        h("img.hyper-logo", { src:"/zyraxplay-192.png", alt:"ZyraxPlay", width:64, height:64 }),
        h("h1.landing__title", { text: code ? "Sala " + code : "ZyraxPlay" }),
        h("p.landing__tagline", {
          text: "Una pantalla para todos.",
        }),
      ),
      h(
        "div.landing__cols",
        null,
        h(
          "section.lobby__card",
          null,
          h("h2.card__title", { text: code ? "Te invitaron a una sala" : "Empieza a ver" }),
          h("label.field-label", { text: "Tu nombre", for: "landingName" }),
          nameField,
          !code && createButton,
          !code && h("div.lobby__or", null, h("span", { text: "o pega un código o enlace" })),
          h("div.lobby__join", null, codeField, joinButton),
          message,
          code && h("a.back-link", { href: "/", text: "Volver al inicio" }),
          !code && state.lastRoom && h("button.resume", {
            text: "Volver a la sala " + state.lastRoom,
            onClick: () => { codeField.value = state.lastRoom; joinButton.click() },
          }),
        ),
        h(
          "section.lobby__card.rooms",
          null,
          h(
            "div.rooms__head",
            null,
            h("h2.card__title", { text: "Salas abiertas" }),
            roomsCount,
          ),
          h("p.rooms__note", {
            text: "En vivo ahora",
          }),
          roomsList,
        ),
      ),
    ),
  )

  if (code) {
    joinButton.dataset.tone = "primary"
    nameField.addEventListener("keydown", e => { if (e.key === "Enter") joinButton.click() })
  }
  nameField.id = "landingName"
  renderOpenRooms(roomsList, [], pickRoom)
  loadRooms()

  // Someone opens a room while you are looking at the list, so the list has to
  // keep up. Cheap poll, and only while this page is actually on screen.
  stopRoomsPoll()
  roomsPoll = setInterval(() => {
    if (!document.hidden && !els.lobby.hidden) loadRooms()
  }, 5000)

  if (matchMedia("(pointer: fine)").matches) setTimeout(() => (state.name ? codeField : nameField).focus({ preventScroll: true }), 80)
}

/* --------------------------------------------------------------------------
   Boot
   -------------------------------------------------------------------------- */

/** Walk into a room: put it in the URL, wire the socket, show the app. */
function enterRoom(code) {
  room.code = normalizeCode(code)
  history.replaceState(null, "", `/${room.code}`)

  stopRoomsPoll()
  els.lobby.hidden = true
  els.app.hidden = false
  els.app.dataset.theatre = String(Boolean(state.theatre))
  els.app.style.setProperty("--chat-alpha", String(state.chatOpacity ?? 0.54))
  els.panel.dataset.large = String(Boolean(state.largeText))
  els.stage.append(volumePopover)
  els.controls.hidden = false

  renderControls()
  renderTopbar()
  renderPanel()
  showIdle()
  trackKeyboard()

  room.socket?.close()
  room.socket = connectParty({
    code: room.code,
    name: state.name || "Invitado",
    clientId: state.clientId,
    onEvent: handleRoomEvent,
  })
}

async function boot() {
  const configuration = api.config().catch((error) => ({
    configured: false,
    error: `No se pudo hablar con el servidor: ${error.message}`,
  }))

  configuration.then(config => {
    room.config = config
    if (config.configured && !navigator.connection?.saveData) preparePlayer()
    if (!els.app.hidden && !room.hb && !room.starting && !room.activity) showIdle()
  })
  // /ABC123 walks straight into that room; anything else is the lobby.
  const fromUrl = normalizeCode(location.pathname.slice(1))
  if (fromUrl.length === 6 && state.name) {
    enterRoom(fromUrl)
    return
  }
  showLobby({ code: fromUrl.length === 6 ? fromUrl : "" })
}

boot()

// Handy from the console while developing.
window.watchParty = room
