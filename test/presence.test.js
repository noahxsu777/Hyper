import test from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { once } from "node:events"
import { WebSocket } from "ws"
import { createRoomHub } from "../server/rooms.js"

test("live invitations, snapshots, duplicate tabs and private room recovery", { timeout: 8000 }, async t => {
  const server = createServer()
  const hub = createRoomHub(server)
  const clients = new Set()
  t.after(() => {
    for (const client of clients) client.terminate()
    hub.close()
    server.close()
  })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const { code } = hub.createRoom()

  async function open(name, expected = "welcome") {
    const ws = new WebSocket(`ws://127.0.0.1:${server.address().port}/ws`)
    clients.add(ws)
    await once(ws, "open")
    const send = payload => ws.send(JSON.stringify(payload))
    const next = (type, matches = () => true) => new Promise(resolve => {
      function read(data) {
        const event = JSON.parse(data)
        if (event.type !== type || !matches(event)) return
        ws.off("message", read)
        resolve(event)
      }
      ws.on("message", read)
    })
    const result = next(expected)
    send({ type: "join", code, name, clientId: name })
    return { ws, next, send, result: await result }
  }

  const host = await open("A")
  assert.equal(host.result.role, "owner")
  const arrival = host.next("presence")
  const guest = await open("B")
  assert.deepEqual((await arrival).viewers, guest.result.viewers)
  assert.equal(guest.result.viewers.length, 2)
  const ready = host.next("presence")
  guest.send({ type: "ready", ready: true })
  assert.equal((await ready).viewers[1].ready, true)
  const lock = guest.next("presence", e => e.locked)
  host.send({ type: "lock", locked: true })
  assert.equal((await lock).locked, true)
  await open("C", "denied")
  const left = host.next("presence")
  guest.ws.close()
  assert.equal((await left).viewers.length, 1)
  const back = await open("B")
  assert.equal(back.result.viewers.length, 2)
  const replaced = once(back.ws, "close")
  const latest = await open("B")
  assert.equal((await replaced)[0], 4001)
  assert.equal(latest.result.viewers.length, 2)
  const snapshot = latest.next("welcome")
  latest.send({ type: "sync" })
  assert.equal((await snapshot).token, latest.result.token)
  const pulse = latest.next("pulse")
  latest.send({ type: "pulse" })
  await pulse
})

test("12 hour cutoff survives snapshots and retains more than 120 messages", () => {
  const server = createServer()
  const hub = createRoomHub(server)
  const copy = createRoomHub(createServer())
  try {
    const room = hub.createRoom()
    const now = Date.now()
    const ttl = 12 * 3600000
    room.post({ id: "expired", at: now - ttl })
    for (let i = 0; i < 220; i++) room.system("test " + i)
    copy.restore(JSON.parse(JSON.stringify(hub.serialize())))
    const restored = copy.getRoom(room.code)
    assert.equal(restored.history.length, 220)
    assert.equal(restored.nextId, room.nextId)
    const first = restored.history[0].at
    assert.equal(restored.pruneHistory(first + ttl - 1).length, 220)
    assert.equal(restored.pruneHistory(restored.history.at(-1).at + ttl).length, 0)
  } finally {
    hub.close()
    copy.close()
  }
})

test("restart keeps playback and pause state but never reopens a closed app", () => {
  const hub = createRoomHub(createServer())
  const copy = createRoomHub(createServer())
  try {
    const paused = hub.createRoom(), live = hub.createRoom(), closed = hub.createRoom(), playing = hub.createRoom()
    paused.setActivity({kind:"youtube",videoId:"dQw4w9WgXcQ",playing:false,position:123.5,at:Date.now()})
    playing.setActivity({...paused.activity,playing:true,at:Date.now()-3000})
    live.setActivity({kind:"twitch",channel:"ibai"})
    closed.setActivity(paused.activity)
    closed.setActivity(null)
    copy.restore(JSON.parse(JSON.stringify(hub.serialize())))
    assert.deepEqual(copy.getRoom(paused.code).publicActivity(),paused.publicActivity())
    assert.deepEqual(copy.getRoom(live.code).publicActivity(),live.publicActivity())
    assert.equal(copy.getRoom(closed.code).publicActivity(),null)
    const video = copy.getRoom(playing.code).publicActivity()
    assert.equal(video.playing,true)
    assert.ok(video.position >= 126.5)
  } finally { hub.close(); copy.close() }
})

test("only the last explicit exit releases immediately, reconnection cancels idle release", async t => {
  const server = createServer()
  let released = 0
  const hub = createRoomHub(server,{onIdleSession:()=>released++})
  t.after(()=>{hub.close(); server.close()})
  const room = hub.createRoom()
  assert.equal(room.idleSessionMs,60000)
  room.idleSessionMs = 35
  const first = {readyState:1,OPEN:1,send(){},close(){}}
  const second = {...first}
  room.join(first,{name:"A",clientId:"one"})
  room.join(second,{name:"B",clientId:"two"})
  room.handle(first,{type:"leave"})
  assert.equal(room.idleSessionTimer,null)
  room.leave(second)
  assert.ok(room.idleSessionTimer)
  room.join(second,{name:"B",clientId:"two"})
  await new Promise(resolve=>setTimeout(resolve,55))
  assert.equal(released,0)
  room.handle(second,{type:"leave"})
  room.leave(second)
  await new Promise(resolve=>setTimeout(resolve,15))
  assert.equal(released,1)
})
