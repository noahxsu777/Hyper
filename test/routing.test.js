import { test } from "node:test"
import assert from "node:assert/strict"
import { roomRouter } from "../server/routing.js"
import { createRoomHub } from "../server/rooms.js"
import { createServer, get } from "node:http"
import { once } from "node:events"

test("all machines agree on the same room server, even with different DNS order", async () => {
  const a = "123456789abcde", b = "abcdef12345678"
  const select = (self, other) => roomRouter({
    app: "hyper", self, lookup: async () => [[self + " ams," + other + " ams"]]
  })()
  assert.equal(await select(a,b), null)
  assert.equal(await select(b,a), a)
  const unavailable = roomRouter({app:"hyper", self:b, lookup:async()=>[]})
  await assert.rejects(unavailable())
})

test("wrong server replays before websocket upgrade", async t => {
  const server = createServer()
  const hub = createRoomHub(server, {routeRooms: async () => "123456789abcde"})
  t.after(() => { hub.close(); server.close() })
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const req = get({hostname:"127.0.0.1", path:"/ws", port:server.address().port,
    headers:{Connection:"Upgrade", Upgrade:"websocket"}})
  const [res] = await once(req, "response")
  assert.equal(res.headers["fly-replay"],"instance=123456789abcde")
  assert.equal(hub.size, 0)
  res.resume()
})
