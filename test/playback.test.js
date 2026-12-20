import test from "node:test"
import assert from "node:assert/strict"
import { createResizer, economical, streamSize } from "../public/js/core/playback.js"
import { HyperbeamClient } from "../server/hyperbeam.js"

test("automatic mode respects reduced data and limits the requested resolution", () => {
  assert(economical({ saveData:true }, "auto"))
  assert(economical({ downlink:1.5 }, "auto"))
  assert(!economical({ downlink:20 }, "auto"))
  assert(!economical({ downlink:1 }, "smooth"))
  for (const [w,h] of [[360,226],[390,226],[1920,1080],[815,390]]) {
    const [x,y] = streamSize(w,h,3,1920*1080,true)
    assert(x*y <= 960*540)
    assert(x>=256 && y>=256)
  }
  assert.equal(streamSize(0,0,1,0,false),null)
})

test("a burst of overlapping resizes submits only first and final dimensions", async () => {
  const calls = []
  const hb = { async resize(w,h) { calls.push([w,h]); return true } }
  const resize = createResizer()
  await Promise.all(Array.from({length:100}, (_,i) => resize(hb,[600+2*i,400])))
  await resize(hb,[800,400])
  assert.deepEqual(calls,[[600,400],[798,400]])
})

test("request 60 FPS for smooth playback, 30 for economy, skip previously rejected settings", async t => {
  const calls = []
  t.mock.method(globalThis,"fetch",async (url, opts) => {
    const data = JSON.parse(opts.body)
    calls.push(data)
    if (data.user_agent === "invalid") return Response.json({}, {status:400})
    return Response.json({ session_id:"example", embed_url:"test" })
  })
  const client = new HyperbeamClient({apiKey:"test",userAgent:"invalid"})
  await client.createSession({region:"NA"})
  assert.equal(calls.at(-1).fps,60)
  assert.equal(calls.at(-1).region,"NA")
  assert.equal(calls.at(-1).quality.mode,"smooth")
  assert.equal(calls.length,2)
  await client.createSession({region:"invalid", economy:true})
  assert.equal(calls.length,3)
  assert.equal(calls[2].fps,30)
  assert.equal(calls[2].region,undefined)
  assert.equal(calls[2].width,960)
})

test("do not retry quota failures as invalid configuration", async t => {
  const f=t.mock.method(globalThis,"fetch",async () => Response.json({}, {status:429}))
  const client = new HyperbeamClient({apiKey:"test",userAgent:"custom"})
  await assert.rejects(client.createSession(), {status:429})
  assert.equal(f.mock.callCount(),1)
})
