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
     if("welcome".equals(j.optString("type"))){nativeWatch=j.optBoolean("nativeWatch");joined=true;}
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
 static boolean safeScreen(String url){
  HttpUrl u=HttpUrl.parse(url);
  return u!=null&&u.isHttps()&&u.port()==443&&u.username().isEmpty()&&u.password().isEmpty()
      &&u.host().endsWith(".hyperbeam.com")&&(url.equals(u.toString())||(url+"/").equals(u.toString()));
 }
 void screen(String token,String url,boolean filter,Listener done){
  Request.Builder req=new Request.Builder().url(host+"/api/rooms/"+code+"/session").header("x-room-token",token);
  if(url==null)req.delete();
  else req.post(RequestBody.create(MediaType.parse("application/json"),data("startUrl",url,"economy",true,"adblock",filter).toString()));
  http.newCall(req.build()).enqueue(new Callback(){
   public void onFailure(Call c,IOException e){done.event(data("error","Sin respuesta. Comprueba si la sala ya tiene pantalla."));}
   public void onResponse(Call c,Response r){
    try(Response response=r){
     if(response.isSuccessful()){done.event(data("ok",true));return;}
     String msg=response.body().string();
     done.event(data("error",msg.contains("VM limit")?"Hyperbeam ya tiene todas las sesiones ocupadas.":response.code()==401?"Permiso caducado. Vuelve a intentarlo.":"Hyperbeam no completó la solicitud. Código "+response.code()));
    }catch(Exception ex){onFailure(c,new IOException(ex));}
   }
  });
 }
 volatile boolean nativeWatch;
 synchronized boolean scroll(String key,String path,int value){
  if(value<0||value>=1<<28||Watch.url(key,path)==null)return false;
  if(nativeWatch)return send("type","app","action","viewport","service",key,"path",path,"viewport",value);
  String title=Watch.withView(key,path,value);
  return title!=null&&send("type","app","action","title","title",title);
 }
 synchronized boolean updateTime(String key,String path,double time,boolean playing){
  if(nativeWatch)return select(key,path,time,playing,false);
  if(!Double.isFinite(time)||time<0||Watch.url(key,path)==null)return false;
  return send("type","app","action","sync","position",time,"playing",playing);
 }
 synchronized boolean select(String key,String path,double time,boolean playing,boolean open){
  if(Watch.url(key,path)==null||!Double.isFinite(time)||time<0)return false;
  if(nativeWatch)return send("type","app","action","webview","service",key,"path",path,"position",time,"playing",playing);
  String title=Watch.title(key,path);
  if(title==null)return false;
  if(open&&!send("type","app","action","open","app","netflix"))return false;
  return send("type","app","action","title","title",title)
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
