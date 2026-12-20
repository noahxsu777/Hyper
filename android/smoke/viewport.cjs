const {chromium}=require('playwright'),assert=require('assert/strict')
;(async()=>{const b=await chromium.launch({args:['--no-sandbox']})
try{
 const [a,g]=await Promise.all([600,820].map(async height=>{
  const p=await b.newPage({viewport:{width:390,height}})
  p.setDefaultTimeout(3000)
  await p.setContent('<!doctype html><body style="margin:0;height:'+height*5+'px"><div id="pane" style="width:200px;height:200px;overflow:auto"><main style="width:600px;height:1000px"></main></div>')
  await p.addScriptTag({path:'src/main/assets/viewport.js'})
  await p.evaluate(()=>window.addEventListener('zyrax-scroll',e=>window.n=e.detail))
  return p
 }))
 for(const y of [1200,2400,0]){
  await a.evaluate(y=>{window.n=null;scrollTo(0,y)},y)
  await a.waitForFunction(()=>Number.isInteger(window.n))
  await g.evaluate(n=>window.__zpView(n),await a.evaluate(()=>window.n))
  assert(Math.abs(await g.evaluate(()=>scrollY)-y*820/600)<2)
 }
 await a.evaluate(()=>{window.n=null;pane.scrollTo(200,500)})
 await a.waitForFunction(()=>Number.isInteger(window.n))
 await g.evaluate(n=>window.__zpView(n),await a.evaluate(()=>window.n))
 assert.deepEqual(await g.evaluate(()=>[pane.scrollLeft,pane.scrollTop]),[200,500])
 console.log('PASS viewport root, bottom, top and nested x/y')
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})
