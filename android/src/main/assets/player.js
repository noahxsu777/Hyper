// Each HTTPS document manages its own visible media. Only timing and the
// three transport operations cross a channel. No window-to-native interface.
(()=>{
 'use strict'
 if(location.protocol!=='https:'||window.__zpTransport)return
 const tag='__ZP_CHANNEL__', children=new Map(), primary=window===top
 let pinned=null,upstream=null,lastWake=0,lastStart=-Infinity,delayed=null,lastState=''
 const visible=node=>{
  const r=node.getBoundingClientRect(),style=getComputedStyle(node)
  if(r.width<110||r.height<58||style.display==='none'||style.visibility==='hidden'||style.opacity==='0')return 0
  if(node===pinned)return 1e8
  return Math.max(0,Math.min(innerWidth,r.right)-Math.max(0,r.left))*Math.max(0,Math.min(innerHeight,r.bottom)-Math.max(0,r.top))
 }
 const valid=s=>s&&Number.isFinite(s.time)&&s.time>=0&&s.time<604801&&typeof s.paused==='boolean'&&Number.isInteger(s.ready)&&s.ready>=0&&s.ready<=4
 const clean=s=>({time:s.time,paused:s.paused,ready:s.ready,seek:s.seek===true,ended:s.ended===true})
 function find(){
  if(document.querySelector('.ad-showing'))return null
  let best=0,pick=null
  const visit=root=>{
   for(const el of root.querySelectorAll('video,iframe,.jwplayer,.video-js,.plyr,.html5-video-player,.dplayer,.flowplayer,.art-video-player')){
    if(el.closest('[data-ad-slot],.video-ads,.ad-container,ins.adsbygoogle'))continue
    if(el.shadowRoot)visit(el.shadowRoot)
    const area=visible(el)
    if(!area||area<=best)continue
    if(el.localName==='iframe'){
     const rec=children.get(el)
     if(!rec||!rec.state||performance.now()-rec.at>2100)continue
     pick={area,node:el,rec,state:rec.state}
    }else if(el.localName==='video'){
     if(!el.currentSrc&&!el.src&&!el.srcObject&&!el.querySelector('source')&&!el.poster)continue
     pick={area,el,state:{time:el.currentTime||0,paused:el.paused||el.ended,ready:el.readyState,seek:Number.isFinite(el.duration)&&el.duration>0,ended:el.ended}}
    }else{
     if(el.id&&el.classList.contains('jwplayer')&&typeof window.jwplayer==='function'){
      try{
       const jw=window.jwplayer(el.id),status=jw.getState(),time=jw.getPosition()
       if(['playing','paused','buffering'].includes(status)&&Number.isFinite(time)&&time>=0){
        pick={area,jw,node:el,state:{time,paused:status==='paused',ready:status==='buffering'?2:4,seek:jw.getDuration()>0,ended:false}}
        best=area
        continue
       }
      }catch{}
     }
     const button=el.querySelector('.jw-display-icon-container .jw-icon-display,.vjs-big-play-button,button.plyr__control--overlaid,button.ytp-large-play-button,.dplayer-play-icon,.fp-play,.art-control-play')
     if(!button||!visibleButton(button))continue
     pick={area,button,state:{time:0,paused:true,ready:0,seek:false,ended:false}}
     // Prefer a loaded video over the player's cover.
     best=area*.5
     continue
    }
    best=area
   }
  }
  visit(document)
  const selected=pick?.node||pick?.el
  pinned=pick&&!pick.state.ended&&(!pick.state.paused||selected===pinned)?selected:null
  return pick
 }
 function visibleButton(el){
  const r=el.getBoundingClientRect()
  return r.width>8&&r.height>8&&!el.closest('a,form')&&!el.disabled&&getComputedStyle(el).visibility!=='hidden'
 }
 function apply(op,value){
  const item=find()
  if(!item||!['play','pause','seek'].includes(op))return
  if(op==='seek'&&(!Number.isFinite(value)||value<0||value>604800))return
  if(item.rec){item.rec.port.postMessage({op,value});return}
  if(item.jw){
   try{
    if(op==='seek'&&item.state.seek)item.jw.seek(value)
    if(op==='play'&&item.state.paused)item.jw.play(true)
    if(op==='pause'&&!item.state.paused)item.jw.pause(true)
   }catch{}
   return
  }
  const v=item.el
  if(op==='pause'){if(v)v.pause();return}
  if(op==='seek'){if(v&&item.state.seek&&!v.seeking)v.currentTime=Math.min(value,v.duration);return}
  if(performance.now()-lastStart<750)return
  lastStart=performance.now()
  if(v&&(v.currentSrc||v.src||v.srcObject||v.querySelector('source'))){
   if(v.paused)v.play().catch(()=>{})
  }else{
   const button=item.button||v?.closest('.jwplayer,.video-js,.plyr,.dplayer,.flowplayer,.art-video-player')?.querySelector('.jw-display-icon-container .jw-icon-display,.vjs-big-play-button,button.plyr__control--overlaid,.dplayer-play-icon,.fp-play,.art-control-play')
   if(button&&visibleButton(button))button.click()
  }
 }
 // Signal the leader's intent even if a lazy player has not created its video.
 function start(){
  if(primary)window.dispatchEvent(new Event('zyrax-start'))
  else upstream?.postMessage({start:true})
 }
 document.addEventListener('click',e=>{
  if(!e.isTrusted||!e.target.closest||e.target.closest('form,a,.ad-showing,.ad-container,[data-ad-slot]'))return
  const button=e.target.closest('.jw-display-icon-container .jw-icon-display,.vjs-big-play-button,button.plyr__control--overlaid,button.ytp-large-play-button,.fp-play,.dplayer-play-icon,.art-control-play,.jw-icon-playback,.vjs-play-control')
  if(!button)return
  const item=find()
  if(item?.state.paused&&visibleButton(button))start()
 },true)
 document.addEventListener('play',e=>{
  if(e.target.localName==='video'&&find()?.el===e.target)start()
 },true)
 function report(force){
  if(!primary&&upstream){
   const item=find(),state=item?.state||null
   const signature=state?[state.paused,state.ready,state.seek,state.ended].join('/'):''
   upstream.postMessage({state,changed:!!force||signature!==lastState})
   lastState=signature
  }else if(primary&&force){
   window.dispatchEvent(new Event('zyrax-media'))
  }
 }
 function wake(){
  if(performance.now()-lastWake<40){
   if(delayed==null)delayed=setTimeout(()=>{delayed=null;wake()},45)
   return
  }
  lastWake=performance.now();report(true)
 }
 window.addEventListener('message',event=>{
  if(event.data!==tag||!event.origin.startsWith('https://')||event.ports.length!==1)return
  const frame=Array.from(document.querySelectorAll('iframe')).find(f=>f.contentWindow===event.source)
  if(!frame)return
  const old=children.get(frame);if(old)old.port.close()
  const rec={port:event.ports[0],state:null,at:0}
  children.set(frame,rec)
  rec.port.postMessage({connected:true})
  rec.port.onmessage=e=>{
   if(!frame.isConnected||children.get(frame)!==rec)return
   if(e.data?.start===true){
    if(visible(frame)&&find()?.rec===rec)start()
    return
   }
   const s=e.data?.state
   rec.state=valid(s)?clean(s):null;rec.at=performance.now()
   if(e.data?.changed)wake()
  }
 })
 for(const ev of ['loadedmetadata','playing','pause','seeked','ended','canplay','emptied'])document.addEventListener(ev,wake,true)
 if(!primary){
  let connected=false,attempts=0
  function connect(){
   if(connected||attempts++>=5)return
   upstream?.close()
   const ch=new MessageChannel()
   upstream=ch.port1
   upstream.onmessage=e=>{
    if(e.data?.connected){connected=true;report(true);return}
    apply(e.data?.op,e.data?.value)
   }
   parent.postMessage(tag,'*',[ch.port2])
   setTimeout(connect,800)
  }
  connect()
 }
 setInterval(()=>{
  for(const [f,c] of children)if(!f.isConnected){c.port.close();children.delete(f)}
  if(!primary&&!document.hidden)report(false)
 },320)
 Object.defineProperty(window,'__zpTransport',{value:()=>{
  const item=find()
  if(!item)return null
  const s=item.state
  return {get currentTime(){return s.time},set currentTime(n){apply('seek',n)},
    paused:s.paused,ended:s.ended,readyState:s.ready,duration:s.seek?1:Infinity,
    play(){apply('play');return Promise.resolve()},pause(){apply('pause')}}
 }})
})()
