const {chromium}=require('playwright'),fs=require('fs'),assert=require('assert/strict')
;(async()=>{const b=await chromium.launch({args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']})
try{
 const src=fs.readFileSync('src/main/java/app/zyraxplay/mobile/Main.java','utf8')
 const prefix=src.match(/static final String VIDEO="(.*)";/)[1]
 const read=prefix+src.match(/w.evaluateJavascript\(VIDEO\+"(return v\?.*?)",raw/)[1]
 const toggle=prefix+"const run=v?v.paused:true;"+src.split('"+run+"')[1].split('",r->')[0]
 const clip=fs.readFileSync(process.argv[2])
 const pages=[await b.newPage(),await b.newPage()]
 const [leader,guest]=pages
 for(const p of pages){
  p.setDefaultTimeout(5000); p.on('pageerror',err=>console.error(err))
  await p.addInitScript({path:'src/main/assets/player.js'})
  await p.route('**/*',r=>{
   const url=new URL(r.request().url())
   if(url.pathname==='/clip.webm'){
    const off=Number((r.request().headers().range||'').match(/bytes=(\d+)/)?.[1]||0)
    return r.fulfill({status:206,headers:{'content-type':'video/webm','accept-ranges':'bytes','content-range':'bytes '+off+'-'+(clip.length-1)+'/'+clip.length},body:clip.subarray(off)})
   }
   const body=url.host==='room.test'?'<iframe src="https://wrapper.test/" width="600" height="350" allow="autoplay"></iframe>':url.host==='wrapper.test'?'<iframe src="https://provider.test/" width="560" height="310" allow="autoplay"></iframe>':'<video muted controls width="500" height="280" preload="'+(p===guest?'none':'auto')+'" src="/clip.webm"></video>'
   return r.fulfill({contentType:'text/html',body})
  })
  await p.goto('https://room.test/')
  await p.waitForFunction(()=>!!window.__zpTransport())
 }
 await leader.waitForFunction(()=>window.__zpTransport()?.readyState>0)
 console.log('before',await leader.evaluate(read),await guest.evaluate(read))
 assert.equal((await guest.evaluate(read))[3],0)
 await leader.evaluate(prefix+'v.currentTime=12;v.play()})()')
 await leader.waitForFunction(()=>window.__zpTransport()?.currentTime>=12&&!window.__zpTransport()?.paused)
 await guest.evaluate(prefix+'if(v&&v.paused)v.play().catch(()=>{});})()')
 await guest.waitForFunction(()=>window.__zpTransport()?.readyState>0&&!window.__zpTransport()?.paused)
 const time=(await leader.evaluate(read))[0]
 await guest.evaluate(prefix+'v.currentTime='+time+';})()')
 await guest.waitForFunction(()=>window.__zpTransport()?.currentTime>=12)
 console.log('playing',await leader.evaluate(read),await guest.evaluate(read))
 assert(Math.abs((await leader.evaluate(read))[0]-(await guest.evaluate(read))[0])<0.7)
 for(const p of pages)await p.evaluate(()=>{document.body.style.height='3000px';window.scrollTo(0,1200)})
 await guest.waitForTimeout(500)
 for(const p of pages)assert((await p.evaluate(read))[0]>12)
 await leader.evaluate(toggle)
 await leader.waitForFunction(()=>window.__zpTransport()?.paused)
 await guest.evaluate(prefix+'v.pause()})()')
 await guest.waitForFunction(()=>window.__zpTransport()?.paused)
 console.log('paused',await leader.evaluate(read),await guest.evaluate(read))
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1})