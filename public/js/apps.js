/**
 * The room's apps: what the shared screen shows when it is not the Hyperbeam
 * browser. Synced YouTube, a Twitch channel, Netflix start cues, and board
 * games whose rules live on the server.
 *
 * This module draws and sends intentions; the server owns every decision.
 */

import { fill, h } from "./core/dom.js"
import { icon } from "./core/icons.js"
import { api } from "./core/api.js"

/* ------------------------------------------------------------- catalog */

export const pelisJuanita = {
  id:"pelisjuanita", section:"Medios", name:"Pelis Juanita", tone:"#ff5845",
  logo:"/pelisjuanita.webp", url:"https://pelisjuanita.com/inicio.php?redirect=%2Fmovies%2F",
  desc:"Películas en el navegador compartido",
}

export const browserApps = [
  pelisJuanita,
  {
    id:"peelink", section:"Medios", name:"Peelink", tone:"#00ebdb",
    logo:"/peelink.webp", url:"https://www.peelink2.com/inicio",
    desc:"Explora Peelink en la sala o por tu cuenta",
  },
  {
    id:"freedrama", section:"Medios", name:"FreeDrama", tone:"#ec009c",
    logo:"/freedrama.webp", url:"https://freedrama.ai/",
    desc:"Disfruta dramas en la sala o por tu cuenta",
  },
]

export const APP_CATALOG = [
  {
    id: "youtube", section: "Medios", name: "YouTube", mark: "▶", tone: "#ff0033",
    desc: "Vídeos y música, sincronizados para toda la sala",
  },
  {
    id: "twitch", section: "Medios", name: "Twitch", mark: "T", tone: "#9146ff",
    desc: "Streams en vivo, todos en el mismo canal",
  },
  {
    id: "netflix", section: "Medios", name: "Netflix", mark: "N", tone: "#e50914",
    desc: "En la sala o con tu propia cuenta",
  },
  ...browserApps,
  {
    id: "c4", section: "Juegos", name: "Cuatro en raya", mark: "●", tone: "#e5484d",
    desc: "Conecta cuatro fichas en una fila",
  },
  {
    id: "chess", section: "Juegos", name: "Ajedrez", mark: "♞", tone: "#9b9ba5",
    desc: "Con todas las reglas: enroque, al paso, jaque mate",
  },
  {
    id: "damas", section: "Juegos", name: "Damas", mark: "◉", tone: "#f5a623",
    desc: "Captura obligatoria y damas coronadas",
  },
  {
    id: "ttt", section: "Juegos", name: "Tres en raya", mark: "✕", tone: "#30a46c",
    desc: "El clásico de tres en línea",
  },
]

/**
 * Everything this module needs from the room, handed over once:
 * { send, canModerate, you, sheet, toast, container, cueLayer, browserLive }
 */
let ctx = null
export function initApps(context) {
  ctx = context
}

const videoCache = new Map()

function videoCard(video, index, play) {
  const preview = h("span.ytresult__thumb.loading")
  const image = h("img", { alt:"", decoding:"async", loading:index < 6 ? "eager" : "lazy",
    fetchpriority:index < 2 ? "high" : "auto" })
  image.onload = () => preview.classList.remove("loading")
  image.onerror = () => {
    if (video.thumb && image.src !== video.thumb && !image.dataset.retried) {
      image.dataset.retried = "1"
      image.src = video.thumb
      return
    }
    preview.classList.remove("loading")
    image.onerror = null
    image.className = "thumb-fallback"
    image.src = "/youtube.svg"
  }
  image.src = "https://i.ytimg.com/vi/" + encodeURIComponent(video.id) + "/mqdefault.jpg"
  preview.append(image)
  if (video.duration) preview.append(h("span.ytresult__time",{text:video.duration}))
  return h("button.ytresult", {type:"button",onClick:()=>play(video.id)},preview,
    h("span.ytresult__title",{text:video.title}), h("span.ytresult__channel",{text:video.channel}))
}

export function openVideoSheet() {
  ctx.sheet((close, lifetime) => {
    const grid = h("div.ytsheet", { "aria-live":"polite" })
    const field = h("input.field", {type:"search", placeholder:"Video, artista o enlace",
      "aria-label":"Buscar en YouTube", enterkeyhint:"search", autocomplete:"off", maxlength:500})
    let controller, activeKey
    function stop() {
      controller?.abort()
      activeKey = null
    }
    lifetime.addEventListener("abort", stop, {once:true})
    function play(video) {
      ctx.send({action:ctx.currentApp() === "youtube" ? "video" : "open",app:"youtube",video})
      close()
    }
    function hint(text) { fill(grid,h("p.search-hint",{text})) }
    function show(videos) {
      if (!videos.length) return hint("Sin resultados. Prueba con otro nombre.")
      fill(grid,h("div.ytsearch__grid",null,...videos.map((v,i)=>videoCard(v,i,play))))
      grid.scrollTop = 0
    }
    async function run() {
      const query = field.value.trim()
      if (!query) return field.focus()
      if (/^[\w-]{11}$/.test(query) || /^(?:https?:\/\/)?(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be)\//i.test(query)) return play(query)
      field.blur()
      const key = query.toLowerCase()
      if (activeKey === key) return
      stop()
      const saved = videoCache.get(key)
      if (saved && Date.now() - saved.time < 300000) return show(saved.videos)
      activeKey = key
      const task = controller = new AbortController()
      const timeout = setTimeout(()=>task.abort(),12000)
      grid.setAttribute("aria-busy","true")
      fill(grid,h("div.ytsearch__grid",{"aria-label":"Buscando videos"},
        ...Array.from({length:6},()=>h("div.yt-placeholder",null,h("span.ytresult__thumb.loading"),h("i"),h("i")))))
      grid.scrollTop = 0
      try {
        const { videos } = await api.youtube(query,task.signal)
        if (task.signal.aborted || lifetime.aborted || controller !== task) return
        videoCache.set(key,{time:Date.now(),videos})
        if (videoCache.size > 20) videoCache.delete(videoCache.keys().next().value)
        show(videos)
      } catch {
        if (controller !== task || lifetime.aborted || !activeKey) return
        fill(grid,h("p.search-hint",{text:"No se pudo cargar la búsqueda. También puedes pegar un enlace."}),
          h("button.btn",{text:"Reintentar",onClick:run}))
      } finally {
        clearTimeout(timeout)
        if (controller === task) {
          activeKey = null
          grid.setAttribute("aria-busy","false")
        }
      }
    }
    field.oninput = () => {
      stop()
      grid.removeAttribute("aria-busy")
      fill(grid)
    }
    field.onkeydown = e => { if (e.key === "Escape") close() }
    queueMicrotask(()=>{ if(field.isConnected) field.focus({preventScroll:true}) })
    return [
      h("div.sheet__title.yt-title",null,h("img",{src:"/youtube.svg",alt:""}),"YouTube",
        h("button",{type:"button","aria-label":"Cerrar búsqueda",html:icon("x",{size:19}),onClick:close})),
      h("form.ytpick",{onSubmit:e=>{e.preventDefault();run()}},field,
        h("button.btn",{type:"submit","aria-label":"Buscar",html:icon("search",{size:22})})),
      grid,
    ]
  })
}

/* -------------------------------------------------------------- gallery */

export function openAppsGallery() {
  ctx.sheet((close) => {
    const grid = h("div.apps__grid")
    const search = h("input.field", {
      type: "search",
      placeholder: "Buscar apps…",
      "aria-label": "Buscar apps",
      onInput: () => draw(search.value),
    })

    const blocked = ctx.browserLive()

    const draw = (query = "") => {
      const q = query.trim().toLowerCase()
      const matches = APP_CATALOG.filter(
        (app) => !q || app.name.toLowerCase().includes(q) || app.desc.toLowerCase().includes(q),
      )
      const sections = [...new Set(matches.map((app) => app.section))]
      fill(
        grid,
        matches.length === 0 ? h("p.apps__none", { text: "Ninguna app se llama así." }) : null,
        ...sections.flatMap((section) => [
          h("div.apps__section", { text: section }),
          h(
            "div.apps__tiles",
            null,
            ...matches
              .filter((app) => app.section === section)
              .map((app) => {
                const tile = h(
                  "button.app-tile",
                  {
                    type: "button",
                    disabled: blocked,
                    onClick: () => {
                      if (app.url) { close(); return ctx.openBrowserApp(app) }
                      if (app.id === "netflix") { close(); return ctx.openNetflix() }
                      launchApp(app.id)
                      close()
                    },
                  },
                  app.section === "Medios" ? h("img.app-tile__mark", { src: app.logo || "/" + app.id + ".svg", alt: "" }) : h("span.app-tile__mark", { text: app.mark, style: { background: app.tone } }),
                  h("span.app-tile__name", { text: app.name }),
                  h("span.app-tile__desc", { text: app.desc }),
                )
                if (app.section !== "Medios") return tile
                return h("div.tile-pair",null,tile,
                  h("button.app-search", {type:"button",disabled:blocked,
                    "aria-label":"Buscar en "+app.name,html:icon("search",{size:19}),
                    onClick:()=>{close();ctx.searchService(app.id)}}))
              }),
          ),
        ]),
      )
    }

    draw()
    if (matchMedia("(pointer: fine)").matches) setTimeout(() => search.focus({ preventScroll: true }), 60)

    return [
      h("div.sheet__title", { text: "Apps de la sala" }),
      h("div.sheet__text", {
        text: blocked
          ? "El navegador compartido está en marcha. Ciérralo para usar las apps: la pantalla es una."
          : "Abrir sitios en el navegador compartido consume minutos de Hyperbeam.",
      }),
      search,
      grid,
      h("button.btn", { type: "button", dataset: { tone: "quiet" }, text: "Cerrar", onClick: close }),
    ]
  })
}

/* -------------------------------------------------------- the active view */

/**
 * One live view at a time. Board games are cheap and redraw whole; YouTube
 * and Twitch keep a stable root, because re-inserting an iframe reloads it.
 */
let view = null
export function currentVideo() {
  return view?.snapshot?.() ?? null
}
let intro, introTimer

export function cancelIntro() {
  clearTimeout(introTimer)
  intro?.remove()
  intro = null
}

function introFor(id) {
  const app = APP_CATALOG.find(item => item.id === id)
  if (!app) return
  cancelIntro()
  const mark = app.section === "Medios"
    ? h("img", {src:"/"+id+".svg", alt:app.name})
    : h("span.game-logo", {text:app.mark, style:{background:app.tone}})
  intro = h("div.brand-splash.app-intro", { role:"status", "aria-label":"Abriendo " + app.name,
    dataset:{id} }, mark, h("div.brand-progress"))
  intro.style.setProperty("--accent-load",app.tone)
  ctx.container.parentElement.append(intro)
  introTimer = setTimeout(cancelIntro, 6500)
}

export function launchApp(id) {
  introFor(id)
  ctx.send({action:"open",app:id})
}

export function renderActivity(activity) {
  const host = ctx.container
  if (!activity) {
    cancelIntro()
    view?.destroy?.()
    view = null
    host.hidden = true
    fill(host)
    return
  }

  host.hidden = false
  const key = activity.kind === "game" ? `game:${activity.game}` : activity.kind
  const id = activity.kind === "game" ? activity.game : activity.kind
  if ((!view || view.key !== key) && intro?.dataset.id !== id) introFor(id)
  if (intro?.dataset.id === id && !intro.dataset.ready) {
    intro.dataset.ready = "true"
    clearTimeout(introTimer)
    introTimer = setTimeout(cancelIntro, matchMedia("(prefers-reduced-motion:reduce)").matches ? 200 : 720)
  }
  if (!view || view.key !== key) {
    view?.destroy?.()
    view = buildView(activity)
    view.key = key
    fill(host, view.root)
  }
  view.update(activity)
}

/** The film's personal volume, forwarded to whichever player is up. */
let appVolume = 100
export function setAppVolume(volume) {
  appVolume = volume
  view?.setVolume?.(volume)
}

function buildView(activity) {
  switch (activity.kind) {
    case "youtube": return youtubeView()
    case "twitch": return twitchView()
    case "netflix": return netflixView()
    case "game": return gameView(activity.game)
    default: return { root: h("div"), update() {} }
  }
}

/** Shared frame: coloured mark, title, and the close button for moderators. */
function appBar(appId, extra = null) {
  const app = APP_CATALOG.find((entry) => entry.id === appId)
  return h(
    "header.appview__bar",
    null,
    app.section === "Medios" ? h("img.app-tile__mark", { src: app.logo || "/" + app.id + ".svg", alt: "" }) : h("span.app-tile__mark", { text: app.mark, style: { background: app.tone } }),
    h("span.appview__title", { text: app.name }),
    extra,
    h("span.appview__spacer"),
    ctx.canModerate()
      ? h("button.icon-btn", {
          type: "button",
          "aria-label": "Cerrar la app",
          html: icon("x", { size: 17 }),
          onClick: () => ctx.send({ action: "close" }),
        })
      : null,
  )
}

/* -------------------------------------------------------------- youtube */

let ytApiPromise = null

/**
 * YouTube's IFrame API, fetched once. It can fail — an ad blocker, a captive
 * portal — and the room must degrade to words instead of a black rectangle.
 */
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  if (!ytApiPromise) {
    ytApiPromise = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timeout")), 10000)
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timer)
        resolve(window.YT)
      }
      const script = document.createElement("script")
      script.src = "https://www.youtube.com/iframe_api"
      script.onerror = () => {
        clearTimeout(timer)
        reject(new Error("network"))
      }
      document.head.append(script)
    }).catch((error) => {
      ytApiPromise = null
      throw error
    })
  }
  return ytApiPromise
}

const mmss = (seconds) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

function youtubeView() {
  let player = null
  let playerId = null
  let ready = false, scrubbing = false, lastState = -1
  let dead = false
  let failed = false
  // The room's clock: position at the moment the last event arrived.
  let synced = { position: 0, playing: false, receivedAt: Date.now(), videoId: null }

  const localPosition = () =>
    synced.position + (synced.playing ? (Date.now() - synced.receivedAt) / 1000 : 0)

  const playerHost = h("div.appview__player", null, h("div"))
  // A strip along the bottom, so it never sits on top of the message YouTube
  // itself paints in the middle of the frame.
  const note = h("p.appview__note.appview__note--float", { hidden: true })
  const body = h("div.appview__body", null, playerHost, note)
  const foot = h("footer.appview__foot")
  const root = h("div.appview__frame", null, appBar("youtube"), body, foot)

  const loader = mediaLoader("youtube", body)
  const say = (text) => {
    note.hidden = !text
    note.textContent = text ?? ""
  }

  async function ensurePlayer(videoId) {
    if (failed) return
    try {
      if (!player) loader.start()
      const YT = await loadYouTubeApi()
      if (dead || videoId !== synced.videoId) return
      if (!player) {
        player = new YT.Player(playerHost.firstChild, {
          videoId,
          width: "100%",
          height: "100%",
          // Our bar is the only remote control; the iframe's own UI would let
          // anyone drive their copy out of sync.
          playerVars: { controls: 0, disablekb: 1, rel: 0, playsinline: 1 },
          events: {
            onReady: () => {
              if (dead) return
              ready = true
              loader.finish()
              playerId = videoId
              player.setVolume(appVolume)
              if (playerId !== synced.videoId) ensurePlayer(synced.videoId)
              else applySync(true)
            },
            onStateChange: playerState,
            onError: (event) => {
              loader.finish()
              cancelIntro()
              // 101/150: the uploader forbade playing outside youtube.com.
              // Common with music videos; the fix is picking another upload.
              const code = Number(event?.data)
              say(
                code === 101 || code === 150
                  ? "Ese vídeo no permite verse fuera de YouTube (lo decide quien lo subió). Busca otra versión."
                  : "YouTube no quiere reproducir ese vídeo aquí. Prueba con otro.",
              )
            },
          },
        })
      } else if (ready && playerId !== videoId) {
        lastState = -1
        playerId = videoId
        if (synced.playing) player.loadVideoById(videoId, localPosition())
        else player.cueVideoById(videoId, localPosition())
      }
    } catch {
      loader.finish()
      cancelIntro()
      failed = true
      say("No se pudo cargar el reproductor de YouTube. Comprueba la conexión y vuelve a abrir la app.")
    }
  }

  // Only an explicit room update may resume playback. The clock corrects drift
  // while the iframe is playing, never while paused or buffering.
  function applySync(hard = false) {
    if (!ready || !player?.seekTo || playerId !== synced.videoId) return
    const target = localPosition()
    const drift = Math.abs((player.getCurrentTime?.() ?? 0) - target)
    if (!synced.playing) player.pauseVideo?.()
    if (hard || drift > 1.5) player.seekTo(target, true)
    if (synced.playing && player.getPlayerState?.() !== 1) player.playVideo?.()
    if (!synced.playing && drift > 1.5) player.pauseVideo?.()
  }

  function togglePlay(playing, fromPlayer = false) {
    if (!ctx.canModerate() || !synced.videoId || playing === synced.playing) return
    if (!ctx.send({action:playing ? "play" : "pause"})) {
      say("Sin conexión. Espera a que vuelva la sala.")
      return
    }
    synced = {...synced,position:localPosition(),playing,receivedAt:Date.now()}
    if (!fromPlayer && ready) {
      if (playing) player.playVideo?.()
      else player.pauseVideo?.()
    }
    drawFoot()
  }

  function playerState(event) {
    if (!ready || dead || playerId !== synced.videoId) return
    const previous = lastState
    lastState = event.data
    if (event.data === 1 && !synced.playing) player.pauseVideo?.()
    if (event.data === 2 && previous === 1 && synced.playing && !scrubbing) togglePlay(false,true)
    if (event.data === 0 && synced.playing) togglePlay(false,true)
  }

  const elapsed = h("span",{text:"0:00"})
  const total = h("span.total-time")
  const timeLabel = h("span.appview__time", null, elapsed, total)
  function seek(position) {
    if (!ready || !ctx.canModerate()) return
    const target = Math.max(0, Math.min(player.getDuration?.() || 86400, position))
    if (!ctx.send({action:"seek",position:target})) return
    synced = {...synced, position:target, receivedAt:Date.now()}
    player.seekTo(target,true)
    if (!synced.playing) player.pauseVideo?.()
    elapsed.textContent = mmss(target)
    seekBar.value = String(target)
  }
  const seekBar = h("input", {
    type:"range",min:"0",max:"100",step:"1",value:"0",disabled:true,
    "aria-label":"Posición del vídeo",
    onInput:()=>{ scrubbing=true; elapsed.textContent=mmss(Number(seekBar.value)) },
    onChange:()=>{ scrubbing=false; seek(Number(seekBar.value)) },
    onPointercancel:()=>{ scrubbing=false },
    onBlur:()=>{ scrubbing=false },
  })
  const ticker = setInterval(() => {
    if (!synced.videoId || !ready || scrubbing) return
    const duration = player.getDuration?.() || 0
    const position = localPosition()
    elapsed.textContent = mmss(Math.min(position,duration || Infinity))
    total.textContent = duration ? " / " + mmss(duration) : ""
    seekBar.disabled = !duration
    if (duration) {
      seekBar.max = String(Math.floor(duration))
      seekBar.value = String(Math.floor(position))
    }
    const status = player.getPlayerState?.()
    if (!synced.playing && status === 1) player.pauseVideo?.()
    if (synced.playing && status === 1 && Math.abs(player.getCurrentTime() - position) > 2) {
      player.seekTo(position,true)
    }
  }, 750)

  function drawFoot() {
    if (!ctx.canModerate()) {
      fill(foot,timeLabel,h("span.appview__note",{text:"Reproducción sincronizada"}))
      return
    }
    if (!synced.videoId) {
      fill(foot,h("button.btn",{type:"button",text:"Buscar vídeo",onClick:openVideoSheet}))
      return
    }
    const skip = seconds => h("button.ctrl", {type:"button",text:seconds < 0 ? "−10" : "+10",
      "aria-label":seconds < 0 ? "Retroceder 10 segundos" : "Avanzar 10 segundos",
      onClick:()=>seek(localPosition()+seconds)})
    fill(foot, h("button.ctrl", {
      type:"button",dataset:{primary:"true"},
      "aria-label":synced.playing ? "Pausar para todos" : "Reproducir para todos",
      html:icon(synced.playing ? "pause" : "play",{size:20}),
      onClick:()=>togglePlay(!synced.playing),
    }),skip(-10),seekBar,skip(10),timeLabel)
  }

  return {
    root,
    snapshot() {
      if (!synced.videoId) return null
      const actual = ready && playerId === synced.videoId && !scrubbing ? player.getCurrentTime?.() : null
      return {kind:"youtube",videoId:synced.videoId,playing:synced.playing,
        position:Number.isFinite(actual) && actual > 0 ? actual : localPosition()}
    },
    update(activity) {
      const changed = activity.videoId !== synced.videoId
      synced = {
        videoId: activity.videoId,
        playing: Boolean(activity.playing),
        position: Number(activity.position) || 0,
        receivedAt: Date.now(),
      }
      if (changed) { scrubbing = false; seekBar.disabled = true; seekBar.value = "0"; elapsed.textContent = "0:00"; total.textContent = "" }
      playerHost.hidden = !synced.videoId
      if (!synced.videoId) say("Toca YouTube para buscar un video o pegar un enlace.")
      else {
        if (!failed) say(null)
        ensurePlayer(synced.videoId).then(() => {
          if (!dead && !changed) applySync()
        })
      }
      drawFoot()
    },
    setVolume(volume) {
      player?.setVolume?.(volume)
    },
    destroy() {
      loader.finish()
      dead = true
      clearInterval(ticker)
      try { player?.destroy?.() } catch { /* already gone */ }
    },
  }
}

/* --------------------------------------------------------------- twitch */

function mediaLoader(id, parent) {
  const cover = h("div.brand-splash", { hidden:true }, h("img", {src:"/"+id+".svg", alt:id}), h("div.brand-progress"))
  parent.append(cover)
  let timer
  function finish() { clearTimeout(timer); cover.hidden = true }
  return { finish, start() {
    finish()
    cover.hidden = false
    timer = setTimeout(finish, 10000)
  } }
}

function twitchView() {
  let current = null
  const frameHost = h("div.appview__player")
  const note = h("p.appview__note", { hidden: true })
  const body = h("div.appview__body", null, frameHost, note)
  const foot = h("footer.appview__foot")
  const root = h("div.appview__frame", null, appBar("twitch"), body, foot)

  const loader = mediaLoader("twitch", body)
  const channelField = h("input.field", {
    type: "text",
    placeholder: "Nombre del canal",
    "aria-label": "Canal de Twitch",
  })
  const sendChannel = () => {
    if (channelField.value.trim()) ctx.send({ action: "channel", channel: channelField.value })
    channelField.value = ""
  }
  channelField.addEventListener("keydown", (event) => {
    if (event.key === "Enter") sendChannel()
  })

  return {
    root,
    update(activity) {
      if (activity.channel && activity.channel !== current) {
        current = activity.channel
        // Twitch's embed insists on knowing its host; live is its own sync.
        const src = `https://player.twitch.tv/?channel=${encodeURIComponent(current)}&parent=${location.hostname}&autoplay=true`
        loader.start()
        fill(frameHost, h("iframe", { src, onLoad: loader.finish, allowfullscreen: "true", allow: "autoplay; fullscreen" }))
      }
      note.hidden = Boolean(current)
      note.textContent = current ? "" : "Toca Elegir canal para empezar."
      fill(
        foot,
        current ? h("span.appview__time", { text: `twitch.tv/${current}` }) : null,
        ctx.canModerate()
          ? h("div.appview__pick", null, channelField, h("button.btn", { type: "button", text: "Cambiar", onClick: sendChannel }))
          : h("span.appview__note", { text: "Quien lleva la sala elige el canal." }),
      )
    },
    destroy() {
      loader.finish()
      fill(frameHost)
    },
  }
}

/* -------------------------------------------------------------- netflix */

const hms = (seconds) => {
  const s = Math.max(0, Math.floor(seconds))
  const hh = Math.floor(s / 3600)
  const mm = Math.floor((s % 3600) / 60)
  return `${hh ? hh + ":" : ""}${String(mm).padStart(hh ? 2 : 1, "0")}:${String(s % 60).padStart(2, "0")}`
}

function netflixView() {
  const title = h("p.netflix__title")
  const stateLine = h("p.netflix__state")
  const linked = h("p.netflix__linked")
  const foot = h("footer.appview__foot")

  // The room's clock for Netflix, mirroring the YouTube one.
  let synced = { playing: false, position: 0, receivedAt: Date.now() }
  const localPosition = () =>
    synced.position + (synced.playing ? (Date.now() - synced.receivedAt) / 1000 : 0)

  const ticker = setInterval(() => {
    stateLine.textContent = `${synced.playing ? "▶ Reproduciendo" : "⏸ En pausa"} · ${hms(localPosition())}`
  }, 500)

  const titleField = h("input.field", {
    type: "text",
    placeholder: "¿Qué están viendo?",
    "aria-label": "Título",
    onChange: () => ctx.send({ action: "title", title: titleField.value }),
  })

  /**
   * The mando code IS the moderator's own room token: it proves to the
   * server both who the extension belongs to and that the room lets them
   * drive. It is theirs already — showing it to them reveals nothing new.
   */
  const linkHelp = h("div.netflix__link", { hidden: true })
  function drawLinkHelp() {
    fill(
      linkHelp,
      h("p.appview__note", {
        text: "Instala la extensión (carpeta extension/ del proyecto, «cargar descomprimida» en chrome://extensions) y pégale estas dos cosas:",
      }),
      h("label.field-label", { text: "Enlace de la sala" }),
      h("input.field", { value: `${location.origin}/${ctx.code()}`, readonly: true, onFocus: (e) => e.target.select() }),
      ctx.canModerate()
        ? h("label.field-label", { text: "Código de mando (solo para ti: convierte tu Netflix en el mando)" })
        : null,
      ctx.canModerate()
        ? h("input.field", { value: ctx.token() ?? "", readonly: true, onFocus: (e) => e.target.select() })
        : null,
      h("p.appview__note", {
        text: "Con la extensión, tu pestaña de Netflix obedece a la sala sola: play, pausa y posición. Sin extensión, sigue la cuenta atrás a mano.",
      }),
    )
  }

  const body = h(
    "div.appview__body.appview__body--netflix",
    null,
    h("a.netflix__mark", { text: "N", href:"https://www.netflix.com/", target:"_blank", rel:"noopener noreferrer", "aria-label":"Abrir Netflix" }),
    title,
    stateLine,
    linked,
    h(
      "ol.netflix__steps",
      null,
      h("li", { text: "Toca la N para abrir Netflix con tu cuenta." }),
      h("li", { text: "Vincúlala con la extensión, o pon el mismo título y espera la señal." }),
      h("li", { text: "Play, pausa y posición viajan solos a las pestañas vinculadas." }),
    ),
    h("button.btn", {
      type: "button",
      dataset: { tone: "quiet" },
      text: "Vincular mi Netflix",
      onClick: () => {
        linkHelp.hidden = !linkHelp.hidden
        if (!linkHelp.hidden) drawLinkHelp()
      },
    }),
    linkHelp,
    h("p.appview__note", {
      text: "Netflix no deja reproducirse dentro de otras webs, así que cada uno reproduce con su cuenta y la sala lleva el compás. Vale igual para Disney+, Prime o Max (la cuenta atrás; la extensión es solo Netflix).",
    }),
  )

  const root = h("div.appview__frame", null, appBar("netflix"), body, foot)

  return {
    root,
    update(activity) {
      synced = {
        playing: Boolean(activity.playing),
        position: Number(activity.position) || 0,
        receivedAt: Date.now(),
      }
      title.textContent = activity.title ? `🎬 ${activity.title}` : ""
      const count = Number(activity.companions) || 0
      linked.textContent = count
        ? `📺 ${count} Netflix ${count === 1 ? "vinculado" : "vinculados"}`
        : ""
      if (document.activeElement !== titleField) titleField.value = activity.title ?? ""
      fill(
        foot,
        ctx.canModerate()
          ? h(
              "div.appview__cues",
              null,
              h("button.ctrl", {
                type: "button",
                dataset: { primary: "true" },
                "aria-label": synced.playing ? "Pausa para todos" : "Play para todos",
                html: icon(synced.playing ? "pause" : "play", { size: 18 }),
                onClick: () => ctx.send({ action: synced.playing ? "pause" : "play" }),
              }),
              titleField,
              h("button.btn", {
                type: "button",
                text: "Cuenta atrás y ¡PLAY!",
                onClick: () => ctx.send({ action: "cue", cue: "countdown" }),
              }),
              h("button.btn", { type: "button", dataset: { tone: "quiet" }, text: "⏸ Pausa", onClick: () => ctx.send({ action: "cue", cue: "pause" }) }),
            )
          : h("span.appview__note", { text: "Atento a la cuenta atrás — o vincula tu Netflix y déjate llevar." }),
      )
    },
    destroy() {
      clearInterval(ticker)
    },
  }
}

/** The big flash everyone sees at once. */
let cueTimers = []
export function showCue(event) {
  const layer = ctx.cueLayer
  cueTimers.forEach(clearTimeout)
  cueTimers = []

  const flash = (text, hold) => {
    layer.hidden = false
    fill(layer, h("div.cue__text", { text }))
    return hold
  }

  const steps =
    event.cue === "countdown"
      ? [["3", 1000], ["2", 1000], ["1", 1000], ["▶ ¡PLAY!", 1600]]
      : event.cue === "play"
        ? [["▶ ¡PLAY!", 1600]]
        : [["⏸ PAUSA", 1600]]

  let delay = 0
  for (const [text, hold] of steps) {
    cueTimers.push(setTimeout(() => flash(text, hold), delay))
    delay += hold
  }
  cueTimers.push(
    setTimeout(() => {
      layer.hidden = true
      fill(layer)
    }, delay),
  )
}

/* ---------------------------------------------------------------- games */

const CHESS_GLYPHS = { K: "♚", Q: "♛", R: "♜", B: "♝", N: "♞", P: "♟" }
const SEAT_TONES = { p1: "var(--accent)", p2: "#e5484d" }

function gameView(game) {
  const boardHost = h("div.gameview__board")
  const seatsBar = h("div.gameview__seats")
  const status = h("p.gameview__status")
  const body = h("div.appview__body.appview__body--game", null, seatsBar, boardHost, status)
  const root = h("div.appview__frame", null, appBar(game), body)

  // Board-local selection (chess and damas pick a piece, then a square).
  let selected = null

  const mySeat = (activity) => {
    const you = ctx.you()
    if (!you) return null
    if (activity.seats.p1?.id === you.id) return "p1"
    if (activity.seats.p2?.id === you.id) return "p2"
    return null
  }

  function drawSeats(activity) {
    const mine = mySeat(activity)
    const pill = (seat) => {
      const held = activity.seats[seat]
      const takeable = !held || !held.here
      return h(
        "div.seat",
        { dataset: { seat } },
        h("span.seat__dot", { style: { background: SEAT_TONES[seat] } }),
        held
          ? h("span.seat__name", { text: held.name + (held.here ? "" : " (fuera)") })
          : h("span.seat__name.seat__name--empty", { text: "Asiento libre" }),
        takeable && !mine
          ? h("button.btn.btn--mini", { type: "button", text: "Jugar", onClick: () => ctx.send({ action: "sit", seat }) })
          : null,
        mine === seat
          ? h("button.btn.btn--mini", { type: "button", dataset: { tone: "quiet" }, text: "Dejar", onClick: () => ctx.send({ action: "stand" }) })
          : null,
      )
    }
    fill(
      seatsBar,
      pill("p1"),
      h("span.gameview__vs", { text: "vs" }),
      pill("p2"),
      h("span.appview__spacer"),
      mine || ctx.canModerate()
        ? h("button.btn.btn--mini", { type: "button", dataset: { tone: "quiet" }, text: "Reiniciar", onClick: () => ctx.send({ action: "reset" }) })
        : null,
    )
  }

  function drawStatus(activity) {
    const { state, seats } = activity
    const nameOf = (seat) => seats[seat]?.name ?? (seat === "p1" ? "Jugador 1" : "Jugador 2")
    const mine = mySeat(activity)
    let text
    if (state.winner === "draw") text = "Tablas."
    else if (state.winner) text = `🏆 Gana ${nameOf(state.winner)}${state.over === "mate" ? " — jaque mate" : ""}.`
    else if (!seats.p1 || !seats.p2) text = "Esperando jugadores: tocad «Jugar»."
    else {
      text = state.turn === mine ? "Te toca." : `Turno de ${nameOf(state.turn)}.`
      if (state.check) text += " ¡Jaque!"
      if (state.chain !== null && state.chain !== undefined) text += " Sigue la captura."
    }
    status.textContent = text
  }

  /** Click plumbing shared by the two pick-then-place boards. */
  const pickOrMove = (activity, index, ownsPiece) => {
    const mine = mySeat(activity)
    if (!mine || activity.state.winner) return
    if (selected === null) {
      if (ownsPiece) selected = index
    } else if (selected === index) {
      selected = null
    } else if (ownsPiece) {
      selected = index
    } else {
      ctx.send({ action: "move", move: { from: selected, to: index } })
      selected = null
    }
    view.update(activity)
  }

  function drawBoard(activity) {
    const { state } = activity
    const mine = mySeat(activity)

    if (game === "ttt") {
      fill(
        boardHost,
        h(
          "div.board.board--ttt",
          null,
          ...state.board.map((cell, i) =>
            h("button.board__cell", {
              type: "button",
              disabled: Boolean(cell) || state.winner || state.turn !== mine,
              dataset: { seat: cell ?? "", win: state.line?.includes(i) ? "true" : "" },
              text: cell === "p1" ? "✕" : cell === "p2" ? "◯" : "",
              onClick: () => ctx.send({ action: "move", move: { cell: i } }),
            }),
          ),
        ),
      )
      return
    }

    if (game === "c4") {
      fill(
        boardHost,
        h(
          "div.board.board--c4",
          null,
          ...state.board.map((cell, i) =>
            h("button.board__cell.board__cell--c4", {
              type: "button",
              disabled: Boolean(state.winner) || state.turn !== mine,
              "aria-label": `Columna ${(i % 7) + 1}`,
              onClick: () => ctx.send({ action: "move", move: { col: i % 7 } }),
            }, h("span.disc", { dataset: { seat: cell ?? "" } })),
          ),
        ),
      )
      return
    }

    // The two classic boards: dark and light squares, pick a piece, place it.
    const cells = state.board.map((piece, i) => {
      const r = Math.floor(i / 8), c = i % 8
      const dark = (r + c) % 2 === 1
      let content = null
      let owns = false

      if (game === "damas" && piece) {
        const seat = piece.startsWith("1") ? "p1" : "p2"
        owns = seat === mine
        content = h("span.disc.disc--damas", { dataset: { seat, king: piece.endsWith("k") ? "true" : "" } })
      }
      if (game === "chess" && piece) {
        const seat = piece[0] === "w" ? "p1" : "p2"
        owns = seat === mine
        content = h("span.chessman", { dataset: { color: piece[0] }, text: CHESS_GLYPHS[piece[1]] })
      }

      return h(
        "button.board__cell.board__cell--classic",
        {
          type: "button",
          dataset: { dark: String(dark), selected: String(selected === i) },
          onClick: () => pickOrMove(activity, i, owns),
        },
        content,
      )
    })

    fill(boardHost, h("div.board.board--classic", { dataset: { game } }, ...cells))
  }

  return {
    root,
    update(activity) {
      drawSeats(activity)
      drawBoard(activity)
      drawStatus(activity)
    },
    destroy() {
      selected = null
    },
  }
}
