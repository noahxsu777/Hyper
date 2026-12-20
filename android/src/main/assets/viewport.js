// Only geometry and an index into the visible scroll containers leave the page.
(()=>{
 if(window.__zpView)return
 const root=()=>document.scrollingElement||document.documentElement
 function panes(){
  const result=[root()]
  for(const el of document.querySelectorAll('main,section,article,div,ul,[role=feed],[role=list]')){
   if(result.length>=32)break
   if(el===root()||el.clientWidth<100||el.clientHeight<60)continue
   if(el.scrollHeight-el.clientHeight<16&&el.scrollWidth-el.clientWidth<16)continue
   if(!/(auto|scroll)/.test(getComputedStyle(el).overflowX+' '+getComputedStyle(el).overflowY))continue
   if(el.closest('form,dialog,[role=dialog],[contenteditable=true]'))continue
   result.push(el)
  }
  return result
 }
 const ratio=(offset,max,scale)=>max<=0?0:Math.round(Math.min(1,Math.max(0,offset/max))*scale)
 let target,frame=0,last=-1,until=0,wanted=-1,retry=0
 const editing=()=>document.activeElement?.closest('form,input,textarea,[contenteditable=true],[role=dialog]')
 function capture(){
  frame=0
  const el=target===document?root():target
  if(editing()||!el||!el.isConnected||performance.now()<until)return
  const index=el===root()?0:panes().indexOf(el)
  if(index<0)return
  const y=ratio(el.scrollTop,el.scrollHeight-el.clientHeight,8191)
  const x=ratio(el.scrollLeft,el.scrollWidth-el.clientWidth,1023)
  const value=(index<<23)|(x<<13)|y
  if(last!==value){last=value;window.dispatchEvent(new CustomEvent('zyrax-scroll',{detail:value}))}
 }
 document.addEventListener('scroll',e=>{
  target=e.target
  if(!frame)frame=requestAnimationFrame(capture)
 },{capture:true,passive:true})
 function position(){
  const n=wanted,index=n>>>23
  const el=index?panes()[index]:root()
  if(!el||editing())return
  const x=((n>>>13)&1023)/1023*Math.max(0,el.scrollWidth-el.clientWidth)
  const y=(n&8191)/8191*Math.max(0,el.scrollHeight-el.clientHeight)
  until=performance.now()+100
  const scrollable=index?el:window
  scrollable.scrollTo({left:x,top:y,behavior:'instant'})
 }
 function follow(value){
  if(!Number.isInteger(value)||value<0||value>=268435456)return
  wanted=value;clearTimeout(retry)
  position()
  // Recalculate once images and lazy layout have settled.
  retry=setTimeout(()=>{position();retry=setTimeout(position,700)},220)
 }
 Object.defineProperty(window,'__zpView',{value:follow})
})()
