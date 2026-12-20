package app.zyraxplay.mobile;

/** Pixel geometry independent of the WebView, playback clock and screen density. */
final class PlayerSplit {
 final int low,high;
 PlayerSplit(int available,int minimumVideo,int minimumChat){
  high=Math.max(0,available-minimumChat);
  low=Math.min(high,minimumVideo);
 }
 int clamp(int px){return Math.max(low,Math.min(px,high));}
 int restore(float saved,int preferred){
  if(saved<0)return clamp(preferred);
  return clamp(low+Math.round((high-low)*Math.min(1,saved)));
 }
 float ratio(int height){return high==low?-1f:(clamp(height)-low)/(float)(high-low);}
 static final class Drag {
  final float down;
  final int initial,slop;
  boolean moved;
  Drag(float y,int height,int threshold){down=y;initial=height;slop=threshold;}
  int height(float y,PlayerSplit range){
   if(Math.abs(y-down)>slop)moved=true;
   return range.clamp(initial+(moved?Math.round(y-down):0));
  }
 }
}
