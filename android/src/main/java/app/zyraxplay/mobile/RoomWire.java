package app.zyraxplay.mobile;
import okhttp3.*;
import org.json.*;
import java.io.IOException;
import java.util.concurrent.TimeUnit;

final class RoomWire {
 static final String HOST="https://hyper-gt9mvq.fly.dev";
 static final OkHttpClient http=new OkHttpClient.Builder().pingInterval(13,TimeUnit.SECONDS).connectTimeout(10,TimeUnit.SECONDS).build();
 interface Listener {void event(JSONObject data);}
 static JSONObject data(Object... entries){
  JSONObject j=new JSONObject();
  try{for(int n=0;n<entries.length;n+=2)j.put((String)entries[n],entries[n+1]);}
  catch(JSONException e){throw new IllegalArgumentException(e);}
  return j;
 }
 static void rooms(String host,boolean create,Listener listener){
  Request.Builder req=new Request.Builder().url(host+"/api/rooms");
  if(create)req.post(RequestBody.create(MediaType.parse("application/json"),"{}"));
  http.newCall(req.build()).enqueue(new Callback(){
   public void onFailure(Call c,IOException e){listener.event(data("error","Sin conexión. Vuelve a intentarlo."));}
   public void onResponse(Call c,Response r){
    try(Response response=r){listener.event(new JSONObject(response.body().string()));}
    catch(Exception e){listener.event(data("error","El servidor no respondió correctamente."));}
   }
  });
 }
 final String host,code,name,uid;
 final Listener listener;
 volatile WebSocket ws;
 volatile boolean joined;
 RoomWire(String h,String c,String n,String u,Listener l){host=h;code=c;name=n;uid=u;listener=l;}
 synchronized void connect(){
  close(false);
  ws=http.newWebSocket(new Request.Builder().url(host+"/ws").build(),new WebSocketListener(){
   @Override public void onOpen(WebSocket s,Response r){
    synchronized(RoomWire.this){if(s==ws)s.send(data("type","join","code",code,"name",name,"clientId",uid).toString());}
   }
   @Override public void onMessage(WebSocket s,String msg){
    if(s!=ws)return;
    try{
     JSONObject j=new JSONObject(msg);
     if("welcome".equals(j.optString("type")))joined=true;
     listener.event(j);
    }catch(JSONException ignored){}
   }
   @Override public void onFailure(WebSocket s,Throwable t,Response r){lost(s,0);}
   @Override public void onClosing(WebSocket s,int c,String reason){s.close(1000,null);lost(s,c);}
  });
 }
 synchronized void lost(WebSocket s,int c){
  if(ws!=s)return;
  joined=false;ws=null;
  listener.event(data("type",c==4001?"replaced":"disconnected"));
 }
 boolean openNetflix(){
  return send("type","app","action","open","app","netflix");
 }
 // Only the numeric title ID travels, never a login path, query or cookie.
 synchronized boolean netflixTitle(String id,double time,boolean playing){
  if(id==null||!id.matches("[0-9]{1,16}")||!Double.isFinite(time)||time<0)return false;
  return send("type","app","action","title","title","https://www.netflix.com/watch/"+id)
    && send("type","app","action","sync","position",time,"playing",playing);
 }
 synchronized boolean send(Object... fields){return joined && ws!=null && ws.send(data(fields).toString());}
 synchronized void close(boolean leave){
  if(ws!=null){
   if(leave)send("type","leave");
   WebSocket old=ws;ws=null;old.close(1000,null);
  }
  joined=false;
 }
}
