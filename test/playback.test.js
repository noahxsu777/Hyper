import test from "node:test"
import assert from "node:assert/strict"
import { createPlaybackMonitor, createResizer, economical, streamSize, tabletSize } from "../public/js/core/playback.js"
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

test("use default FPS, quality and region, including for older clients", async t => {
  const calls = []
  t.mock.method(globalThis,"fetch",async (url, opts) => {
    const data = JSON.parse(opts.body)
    calls.push(data)
    if (data.user_agent === "invalid") return Response.json({}, {status:400})
    return Response.json({ session_id:"example", embed_url:"test" })
  })
  const client = new HyperbeamClient({apiKey:"test",userAgent:"invalid"})
  await client.createSession({region:"NA"})
  for (const body of calls) for (const key of ["fps","region","quality"]) assert.ok(!(key in body))
  assert.equal(calls.length,2)
  await client.createSession({region:"invalid", economy:true})
  assert.equal(calls.length,3)
  assert.equal(calls[2].fps,undefined)
  assert.equal(calls[2].region,undefined)
  assert.equal(calls[2].width,960)
})

test("do not retry quota failures as invalid configuration", async t => {
  const f=t.mock.method(globalThis,"fetch",async () => Response.json({}, {status:429}))
  const client = new HyperbeamClient({apiKey:"test",userAgent:"custom"})
  await assert.rejects(client.createSession(), {status:429})
  assert.equal(f.mock.callCount(),1)
})

test("restricted option falls back once to the basic session and remembers it", async t => {
  const calls = []
  t.mock.method(globalThis, "fetch", async (_, opts) => {
    const body = JSON.parse(opts.body)
    calls.push(body)
    if (Object.keys(body).length > 1) return Response.json({
      error: "A feature you are trying to use is restricted, please contact founders@hyperbeam.com to get it enabled"
    }, {status:400})
    return Response.json({session_id:"ok"})
  })
  const client = new HyperbeamClient({apiKey:"test",userAgent:"custom"})
  for (const startUrl of ["https://example.org/a","https://example.org/b"]) {
    const session = await client.createSession({startUrl})
    assert.equal(session.session_id,"ok")
    assert.deepEqual(calls.at(-1), {start_url:startUrl})
  }
  assert.equal(calls.length,3)
})

test("stop after a restricted basic session", async t => {
  const f = t.mock.method(globalThis,"fetch",async () =>
    Response.json({message:"A feature you are trying to use is restricted"}, {status:400}))
  const client = new HyperbeamClient({apiKey:"test"})
  await assert.rejects(client.createSession(), {status:400})
  assert.equal(f.mock.callCount(),2)
})

test("tablet view follows the device and stays within the stream budget", () => {
  assert.deepEqual(tabletSize(390,815,1920*1080,false),[768,1024])
  assert.deepEqual(tabletSize(815,390,1920*1080,false),[1024,768])
  assert.equal(tabletSize(0,0,0,false),null)
  for (const cap of [480000,900000]) {
    const [w,h] = tabletSize(768,1024,cap,true)
    assert.equal(w*4,h*3)
    assert(w*h <= Math.min(cap,960*540))
    assert(w%2 === 0 && h%2 === 0)
  }
})

test("adaptive playback filters short dips and restores quality after a stable interval", () => {
  const fast = {downlink:10}, slow = {downlink:1.2}
  const monitor = createPlaybackMonitor("auto", fast)
  assert.equal(monitor.sample(slow), false)
  assert.equal(monitor.sample(fast), false)
  assert.equal(monitor.sample(slow), false)
  assert.equal(monitor.sample(slow), true)
  assert.equal(monitor.reduced, true)
  for (let i=0; i<12; i++) assert.equal(monitor.sample({downlink:3.1}), false)
  for (let i=0; i<9; i++) assert.equal(monitor.sample(fast), false)
  assert.equal(monitor.sample(fast), true)
  assert.equal(monitor.reduced, false)
  const normal = streamSize(390,226,3,1e6,false)
  const light = streamSize(390,226,3,1e6,true)
  assert(light[0]*light[1] < normal[0]*normal[1])
})

test("smooth mode reacts earlier to sustained dropped frames and ignores suspended samples", () => {
  for (const mode of ["auto","smooth","instant","save"]) {
    const monitor = createPlaybackMonitor(mode,{})
    for(let i=0;i<3;i++) monitor.sample({}, {totalVideoFrames:100*i,droppedVideoFrames:5*i})
    assert.equal(monitor.reduced, mode === "smooth" || mode === "save")
    monitor.resetSamples()
    for(let i=0;i<15;i++) monitor.sample({}, {totalVideoFrames:300,droppedVideoFrames:15})
    assert.equal(monitor.reduced, mode === "smooth" || mode === "save")
  }
})

import { isAdDestination, watchPopups, restoreMovie } from "../public/js/core/adblock.js"

test("adblock is optional and fails open for restricted accounts",async t=>{
  const calls=[]
  t.mock.method(globalThis,"fetch",async (_,opts)=>{
    const body=JSON.parse(opts.body)
    calls.push(body)
    if(body.adblock && calls.length>2) return Response.json({message:"feature restricted"},{status:400})
    return Response.json({session_id:"test"})
  })
  const client=new HyperbeamClient({apiKey:"test"})
  await client.createSession()
  assert(!("adblock" in calls[0]))
  assert.equal((await client.createSession({adblock:true})).adblock,true)
  assert.equal(calls[1].adblock,true)
  const fallback=await client.createSession({adblock:true})
  assert(!fallback.adblock)
  assert.deepEqual(Object.keys(calls.at(-1)),["start_url"])
  await client.createSession()
  assert(calls.at(-1).width)
})

test("popup filtering respects opt-in and keeps existing tabs and other domains",async ()=>{
  let enabled=false,created
  const removed=[]
  const inspect=watchPopups({tabs:{onCreated:{addListener:f=>{created=f}},remove:id=>removed.push(id)}},()=>enabled,assert.fail)
  const url="https://ads.doubleclick.net/x"
  created({id:1,url})
  enabled=true
  assert(!inspect(1,url))
  assert(!inspect(2,url))
  assert(!isAdDestination("https://notdoubleclick.net/x"))
  assert(!isAdDestination("https://example.com/?q=doubleclick.net"))
  created({id:3,url:"about:blank"})
  assert(inspect(3,url))
  created({id:4,pendingUrl:url})
  created({id:5,url:"https://pelisjuanita.com/movies/"})
  await Promise.resolve()
  assert.deepEqual(removed,[3,4])
})

test("capacity errors do not trigger repeated VM requests", async t => {
  let count = 0
  t.mock.method(globalThis, "fetch", async (_, opts) => {
    count++
    assert.equal(JSON.parse(opts.body).offline_timeout, 60)
    return Response.json({error:"You have exceeded the active VM limit"}, {status:400})
  })
  const client = new HyperbeamClient({apiKey:"test"})
  await assert.rejects(client.createSession({adblock:true}), /active VM limit/)
  assert.equal(count, 1)
})

test("restore the movie only for the owner and a matching popup", async () => {
  const popup = {id:4, active:true, openerTabId:3, url:"https://infoxnet.org/test"}
  const movie = {id:3, url:"https://pelisjuanita.com/movies/"}
  const calls = []
  const tabs = {query:async()=>[movie,popup], update:(...args)=>calls.push(args)}
  assert(isAdDestination(popup.url))
  await restoreMovie(tabs,popup.url,()=>false)
  await restoreMovie(tabs,"https://infoxnet.org.example.com/",()=>true)
  assert.equal(calls.length,0)
  await restoreMovie(tabs,popup.url,()=>true)
  assert.deepEqual(calls,[[3,{active:true}]])
  popup.openerTabId = 2
  await restoreMovie(tabs,popup.url,()=>true)
  assert.equal(calls.length,1)
})
